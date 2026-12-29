import { z } from 'zod/mini'

import type { DayChanges, MarketDay, PriceAdjustment } from '../../../domain/market-day'
import { SourceError } from '../../http/errors'
import { requestJson } from '../../http/request'
import { readAdjustments, readDayChanges, readMarketDay } from '../market-day-table'
import { TPEX_SOURCE, tpexLimiter } from './client'

const SITE = 'https://www.tpex.org.tw/www/zh-tw'

// docs/research/data-sources.md §19: every report is one table; a date without data has no rows.
const tableSchema = z.object({
  stat: z.string(),
  date: z.optional(z.string()),
  tables: z.array(z.object({ fields: z.array(z.string()), data: z.array(z.array(z.string())) })),
})
export { tableSchema as tpexTableSchema }

/** First day `afterTrading/otc` has rows for. */
export const TPEX_MARKET_DAYS_FROM = '2007-07-02'

const slashed = (date: string) => date.replaceAll('-', '/')

function tableOf(response: z.infer<typeof tableSchema>, report: string) {
  if (response.stat.toLowerCase() !== 'ok') {
    throw new SourceError('upstream', TPEX_SOURCE, `${report} stat ${response.stat}`)
  }
  const [table] = response.tables
  if (!table) throw new SourceError('schema', TPEX_SOURCE, `${report} has no table`)
  return table
}

const failFor =
  (date: string) =>
  (message: string): never => {
    throw new SourceError('schema', TPEX_SOURCE, `afterTrading/otc ${date} ${message}`)
  }

function closesTable(response: z.infer<typeof tableSchema>, date: string) {
  const table = tableOf(response, 'afterTrading/otc')
  if (table.data.length === 0) return null
  if (response.date !== date.replaceAll('-', '')) failFor(date)(`answered for ${response.date}`)
  return table
}

export function normalizeTpexMarketDay(
  response: z.infer<typeof tableSchema>,
  date: string,
): MarketDay | null {
  const table = closesTable(response, date)
  return table && readMarketDay({ venue: 'otc', date }, table, failFor(date))
}

/** A day that does not compare has a word (除息, 除權, 除權息) in place of the change. */
const changeOf = (cell: (name: string) => string) => {
  const text = cell('漲跌').replaceAll(',', '')
  return /^\D+$/.test(text) ? null : Number(text || Number.NaN)
}

export function normalizeTpexDayChanges(
  response: z.infer<typeof tableSchema>,
  date: string,
): DayChanges | null {
  const table = closesTable(response, date)
  return table && readDayChanges(table, changeOf, failFor(date))
}

/** Every OTC security on `date` (~150 KB); `null` when TPEx has nothing for that date. */
export async function fetchTpexMarketDay(
  date: string,
  signal?: AbortSignal,
): Promise<MarketDay | null> {
  return normalizeTpexMarketDay(await requestCloses(date, signal), date)
}

/** The same report as each security's close and change; `null` when TPEx has nothing. */
export async function fetchTpexDayChanges(
  date: string,
  signal?: AbortSignal,
): Promise<DayChanges | null> {
  return normalizeTpexDayChanges(await requestCloses(date, signal), date)
}

function requestCloses(date: string, signal?: AbortSignal) {
  return requestJson(
    `${SITE}/afterTrading/otc?date=${slashed(date)}&type=EW&response=json`,
    tableSchema,
    { source: TPEX_SOURCE, signal, limiter: tpexLimiter, timeoutMs: 20_000 },
  )
}

/** Capital reductions, par value changes, ETF splits. */
const SHARE_REPORTS = ['revivt', 'pvChgRslt', 'etfSplitRslt'] as const
/** Ex-rights and ex-dividends too. */
const EVENT_REPORTS = ['exDailyQ', ...SHARE_REPORTS] as const
/** Asked from 2008, the par value changes come back empty, without an error [verified 2026-12-29]. */
const FIRST_SHARE_REPORT = '2013-01-01'
/** The reductions take a second for every year asked for. */
const SHARE_REPORT_YEARS = 7

export function normalizeTpexAdjustments(
  response: z.infer<typeof tableSchema>,
  report: string,
): PriceAdjustment[] {
  return readAdjustments(tableOf(response, report), (message) => {
    throw new SourceError('schema', TPEX_SOURCE, `${report} ${message}`)
  })
}

/** OTC securities' price adjustments from `from` through `to`, four requests in turn. */
export async function fetchTpexAdjustments(
  { from, to }: { from: string; to: string },
  signal?: AbortSignal,
  reports: readonly string[] = EVENT_REPORTS,
): Promise<PriceAdjustment[]> {
  const events: PriceAdjustment[] = []
  for (const report of reports) {
    const response = await requestJson(
      `${SITE}/bulletin/${report}?startDate=${slashed(from)}&endDate=${slashed(to)}&response=json`,
      tableSchema,
      { source: TPEX_SOURCE, signal, limiter: tpexLimiter, timeoutMs: 20_000 },
    )
    events.push(...normalizeTpexAdjustments(response, report))
  }
  return events
}

/** The adjustments but for the ex-dividends, back to 2013: some 12 seconds for all of them. */
export async function fetchTpexShareChanges(
  { from, to }: { from: string; to: string },
  signal?: AbortSignal,
): Promise<PriceAdjustment[]> {
  const events: PriceAdjustment[] = []
  let start = from < FIRST_SHARE_REPORT ? FIRST_SHARE_REPORT : from
  while (start <= to) {
    const next = `${Number(start.slice(0, 4)) + SHARE_REPORT_YEARS}-01-01`
    const end = next > to ? to : `${Number(next.slice(0, 4)) - 1}-12-31`
    events.push(...(await fetchTpexAdjustments({ from: start, to: end }, signal, SHARE_REPORTS)))
    start = next
  }
  return events
}
