import { z } from 'zod/mini'
import type { $ZodType, output } from 'zod/v4/core'

import type {
  CompanyEvent,
  CompanyProfile,
  DividendHistory,
  DividendPayout,
  DividendYear,
  MonthlyRevenue,
  PeRiver,
  QuarterlyResult,
} from '../../../domain/fundamentals'
import { toYahooSymbol, type InstrumentId } from '../../../domain/instrument'
import { taipeiDate } from '../../../domain/market'
import { requestJson } from '../../http/request'
import { YAHOO_RESOURCE, YAHOO_SOURCE, yahooLimiter } from './client'

// docs/research/data-sources.md §13. Unofficial: found in Yahoo's front-end code; Taiwan
// securities only (a US symbol answers 404 or nothing).

const text = z.optional(z.nullable(z.string()))
const wrapped = z.optional(
  z.nullable(z.object({ raw: z.optional(z.nullable(z.union([z.string(), z.number()]))) })),
)

const num = (value: string | number | null | undefined): number | null => {
  if (value === null || value === undefined || value === '' || value === '-') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}
const ratio = (value: string | null | undefined): number | null => {
  const n = num(value)
  return n === null ? null : Number((n / 100).toFixed(6))
}
/** `2026-10-01T00:00:00+08:00` → `2026-10-01`; Yahoo dates are Taipei midnights. */
const day = (iso: string | null | undefined): string | null => (iso ? iso.slice(0, 10) : null)

async function get<S extends $ZodType>(
  path: string,
  schema: S,
  signal?: AbortSignal,
): Promise<output<S>> {
  return requestJson(`${YAHOO_RESOURCE}/${path}`, schema, {
    source: YAHOO_SOURCE,
    signal,
    limiter: yahooLimiter,
  })
}
const symbolOf = (id: InstrumentId) => encodeURIComponent(toYahooSymbol(id))

// ── Revenue and EPS: StockServices.revenues ──────────────────────────────────────────────────

export const revenuesSchema = z.object({
  data: z.object({
    result: z.object({
      revenues: z.array(
        z.object({
          date: z.string(),
          revenue: text,
          revenueAcc: text,
          revenueMoM: text,
          revenueQoQ: text,
          revenueYoY: text,
          revenueYoYAcc: text,
          eps: text,
          epsQoQ: text,
          epsYoY: text,
        }),
      ),
    }),
  }),
})
type RevenueRows = z.infer<typeof revenuesSchema>['data']['result']['revenues']

/** Newest first, as Yahoo sends them; months without a revenue figure are left out. */
export function normalizeMonthlyRevenue(rows: RevenueRows): MonthlyRevenue[] {
  return rows.flatMap((row) => {
    const revenue = num(row.revenue)
    if (revenue === null) return []
    return [
      {
        month: row.date.slice(0, 7),
        revenue,
        ytd: num(row.revenueAcc),
        mom: ratio(row.revenueMoM),
        yoy: ratio(row.revenueYoY),
        ytdYoy: ratio(row.revenueYoYAcc),
      },
    ]
  })
}

/** Newest first. A quarter row is dated by its last month (`2026-09-01` is Q3). */
export function normalizeQuarterlyResults(rows: RevenueRows): QuarterlyResult[] {
  return rows.map((row) => ({
    quarter: `${row.date.slice(0, 4)}-Q${Math.ceil(Number(row.date.slice(5, 7)) / 3)}`,
    revenue: num(row.revenue),
    revenueQoq: ratio(row.revenueQoQ),
    revenueYoy: ratio(row.revenueYoY),
    eps: num(row.eps),
    epsQoq: ratio(row.epsQoQ),
    epsYoy: ratio(row.epsYoY),
  }))
}

/** Up to 60 months, newest first; empty for an ETF. */
export async function fetchYahooMonthlyRevenue(
  id: InstrumentId,
  signal?: AbortSignal,
): Promise<MonthlyRevenue[]> {
  const path = `StockServices.revenues;period=month;symbol=${symbolOf(id)}`
  return normalizeMonthlyRevenue((await get(path, revenuesSchema, signal)).data.result.revenues)
}

/** Up to 20 quarters, newest first; empty for an ETF. */
export async function fetchYahooQuarterlyResults(
  id: InstrumentId,
  signal?: AbortSignal,
): Promise<QuarterlyResult[]> {
  const path = `StockServices.revenues;period=quarter;symbol=${symbolOf(id)}`
  return normalizeQuarterlyResults((await get(path, revenuesSchema, signal)).data.result.revenues)
}

// ── Dividends: StockServices.dividendsByYear ─────────────────────────────────────────────────

const cashSchema = z.optional(
  z.nullable(
    z.object({
      cash: text,
      cashPayDate: text,
      date: text,
      recoveryDays: text,
      recoveryExpired: z.optional(z.nullable(z.boolean())),
    }),
  ),
)
const stockSchema = z.optional(
  z.nullable(z.object({ stock: text, stockPayDate: text, date: text })),
)

export const dividendsSchema = z.object({
  dividendByYear: z.array(
    z.object({
      recordType: z.string(),
      yearBySort: text,
      year: text,
      period: text,
      exDate: text,
      exDatePreviousClose: wrapped,
      ytmCashByExDate: text,
      exDividend: cashSchema,
      exRight: stockSchema,
    }),
  ),
})

/**
 * Rows are year summaries (`YEAR`) and payouts (`SUB`); a year paid once has one `YEAR` row that
 * is both, with an ex date (data-sources §13). Newest first. `today` (`YYYY-MM-DD`, Taipei) tells
 * announced payouts from past ones: for those Yahoo's close and yield are today's, not the ex
 * date's.
 */
export function normalizeDividends(
  response: z.infer<typeof dividendsSchema>,
  today: string,
): DividendHistory {
  const payouts: DividendPayout[] = []
  const years: DividendYear[] = []
  for (const row of response.dividendByYear) {
    if (row.recordType === 'YEAR' && row.yearBySort) {
      years.push({
        year: row.yearBySort,
        cash: num(row.exDividend?.cash),
        stock: num(row.exRight?.stock),
        cashYield: ratio(row.ytmCashByExDate),
      })
    }
    if (!row.exDate) continue
    const cashAmount = num(row.exDividend?.cash)
    const cashDate = day(row.exDividend?.date)
    const stockAmount = num(row.exRight?.stock)
    const stockDate = day(row.exRight?.date)
    const exDate = day(row.exDate)!
    const firstEx = [cashDate, stockDate, exDate].filter((d) => d !== null).toSorted()[0]!
    const upcoming = firstEx > today
    // The row's close is the one before its `exDate`, the later of the two when they differ.
    const closeIsCash = !upcoming && cashDate !== null && cashDate === exDate
    payouts.push({
      fiscalYear: row.year ?? '',
      period: row.period ?? '',
      upcoming,
      cash:
        cashAmount !== null && cashAmount > 0 && cashDate
          ? {
              amount: cashAmount,
              exDate: cashDate,
              payDate: day(row.exDividend?.cashPayDate),
              recoveryDays: num(row.exDividend?.recoveryDays),
              recoveryExpired: row.exDividend?.recoveryExpired === true,
            }
          : null,
      stock:
        stockAmount !== null && stockAmount > 0 && stockDate
          ? { amount: stockAmount, exDate: stockDate, payDate: day(row.exRight?.stockPayDate) }
          : null,
      previousClose: closeIsCash ? num(row.exDatePreviousClose?.raw) : null,
      cashYield: upcoming ? null : ratio(row.ytmCashByExDate),
    })
  }
  return { payouts, years }
}

/**
 * Every distribution Yahoo has (2330: back to 1992); empty for a company that never paid. `today`
 * (Taipei) decides which are upcoming; a caller caching per day passes the day of its key.
 */
export async function fetchYahooDividends(
  id: InstrumentId,
  signal?: AbortSignal,
  today: string = taipeiDate(new Date()),
): Promise<DividendHistory> {
  const path = `StockServices.dividendsByYear;symbol=${symbolOf(id)}`
  return normalizeDividends(await get(path, dividendsSchema, signal), today)
}

// ── Company calendar: StockServices.symbolCalendars ──────────────────────────────────────────

export const calendarSchema = z.object({
  calendars: z.array(
    z.object({
      date: z.string(),
      eventType: z.string(),
      eventTypeName: text,
      detail: z.optional(
        z.nullable(
          z.object({
            exDate: text,
            payDate: text,
            cash: text,
            stock: text,
            date: text,
            corpReviewName: text,
            place: text,
            information: text,
            startOfNonTransfer: text,
            endOfNonTransfer: text,
          }),
        ),
      ),
    }),
  ),
})

/** In the source's order (newest first); unknown event types keep their Chinese label. */
export function normalizeCalendar(response: z.infer<typeof calendarSchema>): CompanyEvent[] {
  return response.calendars.map((row): CompanyEvent => {
    const date = row.date.slice(0, 10)
    const d = row.detail
    switch (row.eventType) {
      case 'dividend':
        return {
          kind: 'dividend',
          date,
          exDate: day(d?.exDate),
          payDate: day(d?.payDate),
          cash: num(d?.cash),
          stock: num(d?.stock),
        }
      case 'earningsCall':
        return {
          kind: 'earnings-call',
          date,
          at: d?.date ?? null,
          scope: d?.corpReviewName ?? null,
          place: d?.place ?? null,
          information: d?.information ?? null,
        }
      case 'shareHoldersMeeting': {
        const from = day(d?.startOfNonTransfer)
        const to = day(d?.endOfNonTransfer)
        return {
          kind: 'shareholders-meeting',
          date,
          at: d?.date ?? null,
          place: d?.place ?? null,
          noTransfer: from && to ? { from, to } : null,
        }
      }
      case 'stopLon':
        return { kind: 'stop-lending', date }
      default:
        return { kind: 'other', date, label: row.eventTypeName ?? row.eventType }
    }
  })
}

/** The latest 30 events, past and upcoming. */
export async function fetchYahooCalendar(
  id: InstrumentId,
  signal?: AbortSignal,
): Promise<CompanyEvent[]> {
  const path = `StockServices.symbolCalendars;symbol=${symbolOf(id)}`
  return normalizeCalendar(await get(path, calendarSchema, signal))
}

// ── P/E river: StockServices.perRiver ────────────────────────────────────────────────────────

const series = z.array(z.nullable(z.string()))
export const peRiverSchema = z.object({
  date: z.array(z.string()),
  avgPrice: series,
  epsAcc4Q: series,
  pers: z.optional(z.nullable(z.array(z.string()))),
  '0': z.optional(series),
  '1': z.optional(series),
  '2': z.optional(series),
  '3': z.optional(series),
  '4': z.optional(series),
  '5': z.optional(series),
})

export function normalizePeRiver(response: z.infer<typeof peRiverSchema>): PeRiver {
  const multiples = (response.pers ?? []).map(Number).filter(Number.isFinite)
  const bandKeys = ['0', '1', '2', '3', '4', '5'] as const
  const bands = multiples.map((_, i) => (response[bandKeys[i]!] ?? []).map(num))
  return {
    months: response.date.map((d) => d.replace('/', '-')),
    avgPrice: response.avgPrice.map(num),
    eps4q: response.epsAcc4Q.map(num),
    multiples,
    bands: bands.length === multiples.length ? bands : [],
  }
}

/** 60 months, oldest first; no bands without a positive trailing EPS. */
export async function fetchYahooPeRiver(id: InstrumentId, signal?: AbortSignal): Promise<PeRiver> {
  const path = `StockServices.perRiver;symbol=${symbolOf(id)}`
  return normalizePeRiver(await get(path, peRiverSchema, signal))
}

// ── Company data: StockServices.fundamental ──────────────────────────────────────────────────

export const companySchema = z.object({
  data: z.object({
    result: z.object({
      nameUs: text,
      sectorName: text,
      foundedDate: text,
      listingDate: text,
      director: text,
      president: text,
      spokesperson: text,
      business: text,
      url: text,
      address: text,
      phone: text,
      cpa: text,
      serveAgent: text,
      capital: text,
      capitalShares: text,
      dirSupSHRt: text,
      updatedTs: text,
    }),
  }),
})

/** `19870221` → `1987-02-21`. */
const compactDay = (value: string | null | undefined): string | null =>
  value && /^\d{8}$/.test(value)
    ? `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6)}`
    : null
const words = (value: string | null | undefined): string | null => {
  const trimmed = value?.replaceAll('\r\n', '\n').trim()
  return trimmed ? trimmed : null
}

export function normalizeCompany(response: z.infer<typeof companySchema>): CompanyProfile {
  const r = response.data.result
  const updated = r.updatedTs ? Date.parse(r.updatedTs) : Number.NaN
  return {
    nameEn: words(r.nameUs),
    sector: words(r.sectorName),
    founded: compactDay(r.foundedDate),
    listed: compactDay(r.listingDate),
    chairman: words(r.director),
    president: words(r.president),
    spokesperson: words(r.spokesperson),
    business: words(r.business),
    website: words(r.url),
    address: words(r.address),
    phone: words(r.phone),
    auditor: words(r.cpa),
    transferAgent: words(r.serveAgent),
    capital: num(r.capital),
    shares: num(r.capitalShares),
    directorsHolding: ratio(r.dirSupSHRt),
    updated: Number.isFinite(updated) ? updated : null,
  }
}

/** One request, about 4 KB; also answers for an ETF, with no share count. */
export async function fetchYahooCompany(
  id: InstrumentId,
  signal?: AbortSignal,
): Promise<CompanyProfile> {
  const path = `StockServices.fundamental;symbol=${symbolOf(id)}`
  return normalizeCompany(await get(path, companySchema, signal))
}
