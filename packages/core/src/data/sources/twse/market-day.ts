import { z } from 'zod/mini'

import type { DayChanges, MarketDay, PriceAdjustment } from '../../../domain/market-day'
import { SourceError } from '../../http/errors'
import { requestJson } from '../../http/request'
import { isClosesTable, readAdjustments, readDayChanges, readMarketDay } from '../market-day-table'
import { TWSE_SOURCE, twseLimiter, twseSlowLimiter } from './client'

const RWD = 'https://www.twse.com.tw/rwd/zh'

/** TWSE's answer for a date or period it has nothing for: closed, or not yet published. */
const NO_DATA = '沒有符合條件的資料'

const cells = z.array(z.array(z.string()))

// docs/research/data-sources.md §19 (MI_INDEX): ten tables, one of them every security's close.
const closesSchema = z.object({
  stat: z.string(),
  date: z.optional(z.string()),
  tables: z.optional(
    z.array(z.object({ fields: z.optional(z.array(z.string())), data: z.optional(cells) })),
  ),
})
export { closesSchema as twseClosesSchema }

/** First day `MI_INDEX` answers with every security. */
export const TWSE_MARKET_DAYS_FROM = '2011-01-03'

const compact = (date: string) => date.replaceAll('-', '')

const failFor =
  (date: string) =>
  (message: string): never => {
    throw new SourceError('schema', TWSE_SOURCE, `MI_INDEX ${date} ${message}`)
  }

function closesTable(response: z.infer<typeof closesSchema>, date: string) {
  const fail = failFor(date)
  if (response.stat.includes(NO_DATA)) return null
  if (response.stat !== 'OK') {
    throw new SourceError('upstream', TWSE_SOURCE, `MI_INDEX stat ${response.stat}`)
  }
  if (response.date !== compact(date)) fail(`answered for ${response.date}`)
  const table = response.tables?.find((t) => isClosesTable(t.fields))
  if (!table?.fields || !table.data?.length) return fail('has no closes table')
  return { fields: table.fields, data: table.data }
}

export function normalizeTwseMarketDay(
  response: z.infer<typeof closesSchema>,
  date: string,
): MarketDay | null {
  const table = closesTable(response, date)
  return table && readMarketDay({ venue: 'tse', date }, table, failFor(date))
}

/** The sign comes in a column of its own, as HTML: `+`, `-`, blank when flat, `X` for 不比價. */
const changeOf = (cell: (name: string) => string) => {
  const sign = cell('漲跌(+/-)')
    .replaceAll(/<[^>]*>/g, '')
    .trim()
  if (sign === 'X') return null
  const size = Number(cell('漲跌價差').replaceAll(',', '') || Number.NaN)
  if (sign === '') return size === 0 ? 0 : Number.NaN
  return sign === '+' ? size : sign === '-' ? -size : Number.NaN
}

export function normalizeTwseDayChanges(
  response: z.infer<typeof closesSchema>,
  date: string,
): DayChanges | null {
  const table = closesTable(response, date)
  return table && readDayChanges(table, changeOf, failFor(date))
}

/** Every listed security on `date` (~250 KB); `null` when TWSE has nothing for that date. */
export async function fetchTwseMarketDay(
  date: string,
  signal?: AbortSignal,
): Promise<MarketDay | null> {
  return normalizeTwseMarketDay(await requestCloses(date, signal), date)
}

/** The same report as each security's close and change; `null` when TWSE has nothing. */
export async function fetchTwseDayChanges(
  date: string,
  signal?: AbortSignal,
): Promise<DayChanges | null> {
  return normalizeTwseDayChanges(await requestCloses(date, signal), date)
}

function requestCloses(date: string, signal?: AbortSignal) {
  return requestJson(
    `${RWD}/afterTrading/MI_INDEX?date=${compact(date)}&type=ALLBUT0999&response=json`,
    closesSchema,
    { source: TWSE_SOURCE, signal, limiter: twseLimiter, timeoutMs: 20_000 },
  )
}

const eventsSchema = z.object({
  stat: z.string(),
  fields: z.optional(z.array(z.string())),
  data: z.optional(cells),
})
export { eventsSchema as twseEventsSchema }

/** Capital reductions, par value changes, ETF splits. */
const SHARE_REPORTS = [
  'reducation/TWTAUU', // TWSE's spelling
  'change/TWTB8U',
  'split/TWTCAU',
] as const
/** Ex-rights and ex-dividends too. */
const DIVIDEND_REPORT = 'exRight/TWT49U'
const EVENT_REPORTS = [DIVIDEND_REPORT, ...SHARE_REPORTS] as const
/** Asked from any earlier, the reductions are an error [verified 2026-12-22]. */
const FIRST_SHARE_REPORT = '2011-01-03'

export function normalizeTwseAdjustments(
  response: z.infer<typeof eventsSchema>,
  report: string,
): PriceAdjustment[] {
  if (response.stat.includes(NO_DATA)) return []
  if (response.stat !== 'OK') {
    throw new SourceError('upstream', TWSE_SOURCE, `${report} stat ${response.stat}`)
  }
  return readAdjustments(
    { fields: response.fields ?? [], data: response.data ?? [] },
    (message) => {
      throw new SourceError('schema', TWSE_SOURCE, `${report} ${message}`)
    },
  )
}

/**
 * Listed securities' price adjustments from `from` through `to`, four requests one after another.
 * TWSE builds the ex-dividends on request, in 1 to over 20 seconds whatever the period, the rest
 * within one (data-sources §19).
 */
export async function fetchTwseAdjustments(
  { from, to }: { from: string; to: string },
  signal?: AbortSignal,
  reports: readonly string[] = EVENT_REPORTS,
): Promise<PriceAdjustment[]> {
  const events: PriceAdjustment[] = []
  for (const report of reports) {
    const response = await requestJson(
      `${RWD}/${report}?startDate=${compact(from)}&endDate=${compact(to)}&response=json`,
      eventsSchema,
      {
        source: TWSE_SOURCE,
        signal,
        limiter: report === DIVIDEND_REPORT ? twseSlowLimiter : twseLimiter,
        timeoutMs: 60_000,
      },
    )
    events.push(...normalizeTwseAdjustments(response, report))
  }
  return events
}

/**
 * The adjustments but for the ex-dividends, back to 2011 in one round of a second: few enough for
 * any number of years (432 through 2026).
 */
export const fetchTwseShareChanges = (
  { from, to }: { from: string; to: string },
  signal?: AbortSignal,
) =>
  fetchTwseAdjustments(
    { from: from < FIRST_SHARE_REPORT ? FIRST_SHARE_REPORT : from, to },
    signal,
    SHARE_REPORTS,
  )
