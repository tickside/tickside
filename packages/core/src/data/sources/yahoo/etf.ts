import { z } from 'zod/mini'

import type { DistributionFrequency, EtfHolding, EtfProfile, EtfReturn } from '../../../domain/etf'
import { fromYahooTwSymbol, toYahooSymbol, type InstrumentId } from '../../../domain/instrument'
import { requestJson } from '../../http/request'
import { rowsOf } from '../../http/skipped-rows'
import { YAHOO_RESOURCE, YAHOO_SOURCE, yahooLimiter } from './client'

// docs/research/data-sources.md §16. Unofficial, from Yahoo's front-end code: numbers are strings,
// dates `2026/12/05`; a stock or an unknown symbol answers 500 (etfInfo) or [] (relatedETFs).
// Lists an ETF has no data for come back null, not empty (00635U gold futures: every one).

const text = z.optional(z.nullable(z.string()))
const localized = z.optional(z.nullable(z.object({ local: text })))

const weightRows = z.array(z.object({ name: text, weighting: text }))
const holdingRows = z.array(z.object({ ticker: text, name: text, weighting: text }))

export const etfInfoSchema = z.object({
  basicInfo: z.object({
    fundDisplayName: localized,
    providerCompanyName: localized,
    primaryProspectusBenchmark: text,
    category: text,
    inceptionDate: text,
    totalAssets: text,
    totalAssetsDate: text,
    managementfee: text,
    divCashFreq: text,
  }),
  performance: z.optional(
    z.nullable(
      z.object({
        totalReturn: z.optional(z.nullable(z.record(z.string(), z.nullable(z.string())))),
        navReturn: z.optional(z.nullable(z.record(z.string(), z.nullable(z.string())))),
        returnDate: text,
        premiumDiscount: z.optional(z.nullable(z.object({ date: text, daily: text }))),
      }),
    ),
  ),
  portfolio: z.optional(
    z.nullable(
      z.object({
        assetAllocation: z.optional(
          z.nullable(z.object({ date: text, stock: text, bond: text, cash: text, other: text })),
        ),
        investIndustryWeights: z.optional(
          z.nullable(z.object({ date: text, detail: z.optional(z.nullable(weightRows)) })),
        ),
        top10Holdings: z.optional(
          z.nullable(z.object({ date: text, holdingDetail: z.optional(z.nullable(holdingRows)) })),
        ),
      }),
    ),
  ),
})

const num = (value: string | null | undefined): number | null => {
  if (value === null || value === undefined || value.trim() === '' || value === '-') return null
  const n = Number(value.replace('%', ''))
  return Number.isFinite(n) ? n : null
}
const ratio = (value: string | null | undefined): number | null => {
  const n = num(value)
  return n === null ? null : Number((n / 100).toFixed(6))
}
/** `2026/12/05` → `2026-12-05`. */
const slashDay = (value: string | null | undefined): string | null =>
  value && /^\d{4}\/\d{2}\/\d{2}$/.test(value) ? value.replaceAll('/', '-') : null
const blankToNull = (value: string | null | undefined) => (value?.trim() ? value.trim() : null)

const FREQUENCIES: Record<string, DistributionFrequency> = {
  Monthly: 'monthly',
  Quarterly: 'quarterly',
  'Semi-Annual': 'semiannual',
  Annual: 'annual',
}

// Yahoo's keys: `price_1m`/`nav_1m` … `priceYtd`/`navYtd`; `_2yl` and longer are annualized
// (0050's 2-year market-price figure only fits as a yearly rate, data-sources §16).
const PERIODS: { period: EtfReturn['period']; key: string; annualized: boolean }[] = [
  { period: '1w', key: '_1w', annualized: false },
  { period: '1m', key: '_1m', annualized: false },
  { period: '3m', key: '_3m', annualized: false },
  { period: '6m', key: '_6m', annualized: false },
  { period: 'ytd', key: 'Ytd', annualized: false },
  { period: '1y', key: '_1y', annualized: false },
  { period: '2y', key: '_2yl', annualized: true },
  { period: '3y', key: '_3yl', annualized: true },
  { period: '5y', key: '_5yl', annualized: true },
  { period: '10y', key: '_10yl', annualized: true },
]

export function normalizeEtfInfo(response: z.infer<typeof etfInfoSchema>): EtfProfile {
  const basic = response.basicInfo
  const performance = response.performance ?? {}
  const portfolio = response.portfolio ?? {}
  const total = performance.totalReturn ?? {}
  const nav = performance.navReturn ?? {}
  const allocation = portfolio.assetAllocation
  const premium = ratio(performance.premiumDiscount?.daily)
  return {
    fundName: blankToNull(basic.fundDisplayName?.local),
    issuer: blankToNull(basic.providerCompanyName?.local),
    benchmark: blankToNull(basic.primaryProspectusBenchmark),
    category: blankToNull(basic.category),
    inception: slashDay(basic.inceptionDate),
    totalAssets: num(basic.totalAssets),
    totalAssetsDate: slashDay(basic.totalAssetsDate),
    managementFee: ratio(basic.managementfee),
    distribution: FREQUENCIES[basic.divCashFreq ?? ''] ?? null,
    returns: {
      asOf: slashDay(performance.returnDate),
      // The market-price total return, not `priceReturn`: that one ignores splits (0050's
      // 1:4 in 2025 shows as −31% a year over two years).
      periods: PERIODS.map(({ period, key, annualized }) => ({
        period,
        annualized,
        price: ratio(total[`price${key}`]),
        nav: ratio(nav[`nav${key}`]),
      })).filter((p) => p.price !== null || p.nav !== null),
    },
    premiumDiscount:
      premium === null
        ? null
        : { date: slashDay(performance.premiumDiscount?.date), ratio: premium },
    allocation: allocation
      ? {
          date: slashDay(allocation.date),
          stock: ratio(allocation.stock),
          bond: ratio(allocation.bond),
          cash: ratio(allocation.cash),
          other: ratio(allocation.other),
        }
      : null,
    industries: {
      date: slashDay(portfolio.investIndustryWeights?.date),
      items: (portfolio.investIndustryWeights?.detail ?? []).flatMap((row) => {
        const weight = ratio(row.weighting)
        return row.name && weight !== null ? [{ name: row.name, weight }] : []
      }),
    },
    topHoldings: {
      date: slashDay(portfolio.top10Holdings?.date),
      items: (portfolio.top10Holdings?.holdingDetail ?? []).flatMap((row) => {
        const weight = ratio(row.weighting)
        if (!row.ticker || weight === null) return []
        const id = fromYahooTwSymbol(row.ticker)
        return [
          {
            id,
            code: id ? row.ticker.replace(/\.TWO?$/, '') : row.ticker,
            name: row.name ?? row.ticker,
            weight,
          },
        ]
      }),
    },
  }
}

/** A Taiwan-listed ETF's profile card; a stock or unknown symbol fails (Yahoo answers 500). */
export async function fetchYahooEtfProfile(
  id: InstrumentId,
  signal?: AbortSignal,
): Promise<EtfProfile> {
  const symbol = encodeURIComponent(toYahooSymbol(id))
  const response = await requestJson(
    `${YAHOO_RESOURCE}/ApacFinanceServices.etfInfo;etfRegion=tw;etfSymbol=${symbol}`,
    etfInfoSchema,
    { source: YAHOO_SOURCE, signal, limiter: yahooLimiter },
  )
  return normalizeEtfInfo(response)
}

export const relatedEtfsSchema = rowsOf(
  z.object({
    symbol: z.string(),
    name: z.string(),
    investRate: text,
    totalAssetsM: text,
    updatedTs: text,
  }),
  { source: YAHOO_SOURCE, list: 'relatedETFs' },
)

/** Heaviest weight first; ETFs tickside cannot name as a Taiwan id are left out. */
export function normalizeRelatedEtfs(rows: z.infer<typeof relatedEtfsSchema>): EtfHolding[] {
  return rows
    .flatMap((row): EtfHolding[] => {
      const etf = fromYahooTwSymbol(row.symbol)
      const weight = ratio(row.investRate)
      if (!etf || weight === null) return []
      const assetsM = num(row.totalAssetsM)
      const time = row.updatedTs ? Date.parse(row.updatedTs) : Number.NaN
      return [
        {
          etf,
          name: row.name,
          weight,
          totalAssets: assetsM === null ? null : assetsM * 1e6,
          // A UTC timestamp at 23:00 Taipei: the Taipei date is the day described.
          date: Number.isFinite(time)
            ? new Date(time + 8 * 3_600_000).toISOString().slice(0, 10)
            : null,
        },
      ]
    })
    .toSorted((a, b) => b.weight - a.weight)
}

/** The ETFs holding a Taiwan stock (data-sources §16); an ETF or a stock no ETF holds gets []. */
export async function fetchYahooEtfsHolding(
  id: InstrumentId,
  signal?: AbortSignal,
): Promise<EtfHolding[]> {
  const symbol = encodeURIComponent(toYahooSymbol(id))
  const rows = await requestJson(
    `${YAHOO_RESOURCE}/StockServices.relatedETFs;symbol=${symbol}`,
    relatedEtfsSchema,
    { source: YAHOO_SOURCE, signal, limiter: yahooLimiter },
  )
  return normalizeRelatedEtfs(rows)
}
