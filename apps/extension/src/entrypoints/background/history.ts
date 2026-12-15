import {
  seriesDate,
  type InstitutionalSeries,
  type MarginSeries,
} from '@tickside/core/compute/chip-series'
import { dailyBars, intradayProfile } from '@tickside/core/compute/daily-signals'
import type { Candle } from '@tickside/core/domain/candle'
import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import {
  marketDate,
  marketOf,
  regularSessions,
  taipeiDate,
  zonedClock,
  type HolidayCalendar,
} from '@tickside/core/domain/market'
import {
  isTaiwanTradingDate,
  previousTaiwanTradingDate,
  PUBLISHED_BY,
} from '@tickside/core/domain/publication'
import type {
  AlertHistory,
  HistoryEntry,
  StoredDividends,
} from '@/platform/user-data/alert-history-storage'

/** A failed fetch is asked again after this long, not every tick. */
export const HISTORY_RETRY_MS = 10 * 60_000

export type FetchCandles = (
  ids: InstrumentId[],
  period: 'd' | '5m',
) => Promise<Partial<Record<InstrumentId, Candle[]>>>

/** Instruments K-line alerts watch, whether or not their market is open now. */
export interface HistoryNeeds {
  daily: readonly InstrumentId[]
  intraday: readonly InstrumentId[]
}

/** The trading day an entry is for: a futures night belongs to the next one. */
const marketDay = (id: InstrumentId, now: Date) => marketDate(venueOf(id), now)

/**
 * Brings the candle history for K-line alerts up to date (docs/plans/alerts-v2.md, phase B): each
 * needed instrument whose market is open (`live`) is fetched once per trading day, in one batch
 * per level; a failure is kept as `null` and retried after {@link HISTORY_RETRY_MS}. Entries of
 * needed instruments stay while their market is closed or a quote is missing; instruments no
 * alert needs are dropped. `changed` says whether there is anything new to store.
 */
export async function refreshHistory(
  previous: AlertHistory,
  needs: HistoryNeeds,
  live: ReadonlySet<InstrumentId>,
  now: Date,
  fetchCandles: FetchCandles,
): Promise<{ history: AlertHistory; changed: boolean }> {
  const [daily, dailyChanged] = await refreshLevel(
    previous.daily,
    needs.daily,
    live,
    now,
    (ids) => fetchCandles(ids, 'd'),
    (id, candles) => dailyBars(candles, marketOf(id).timeZone),
  )
  const [intraday, intradayChanged] = await refreshLevel(
    previous.intraday,
    needs.intraday,
    live,
    now,
    (ids) => fetchCandles(ids, '5m'),
    (id, candles) => {
      const market = marketOf(id)
      return intradayProfile(
        candles,
        market.timeZone,
        marketDay(id, now),
        regularSessions(market)[0]!,
      )
    },
  )
  return { history: { ...previous, daily, intraday }, changed: dailyChanged || intradayChanged }
}

function stale<T>(
  entries: Partial<Record<InstrumentId, HistoryEntry<T>>>,
  ids: readonly InstrumentId[],
  now: Date,
): InstrumentId[] {
  return ids.filter((id) => {
    const entry = entries[id]
    if (!entry || entry.day !== marketDay(id, now)) return true
    return entry.data === null && now.getTime() - entry.at >= HISTORY_RETRY_MS
  })
}

async function refreshLevel<T>(
  previous: Partial<Record<InstrumentId, HistoryEntry<T>>>,
  ids: readonly InstrumentId[],
  live: ReadonlySet<InstrumentId>,
  now: Date,
  fetch: (ids: InstrumentId[]) => Promise<Partial<Record<InstrumentId, Candle[]>>>,
  build: (id: InstrumentId, candles: Candle[]) => T | null,
): Promise<[Partial<Record<InstrumentId, HistoryEntry<T>>>, boolean]> {
  const next: Partial<Record<InstrumentId, HistoryEntry<T>>> = {}
  for (const id of ids) if (previous[id]) next[id] = previous[id]
  let changed = Object.keys(previous).length !== Object.keys(next).length
  const due = stale(
    previous,
    ids.filter((id) => live.has(id)),
    now,
  )
  if (due.length === 0) return [next, changed]
  changed = true
  let candles: Partial<Record<InstrumentId, Candle[]>> = {}
  try {
    candles = await fetch(due)
  } catch (error) {
    console.warn('[tickside] candle history for alerts failed', error)
  }
  for (const id of due) {
    const bars = candles[id]
    next[id] = {
      day: marketDay(id, now),
      at: now.getTime(),
      data: bars && bars.length > 0 ? build(id, bars) : null,
    }
  }
  return [next, changed]
}

export type FetchDividends = (
  ids: InstrumentId[],
) => Promise<Partial<Record<InstrumentId, StoredDividends>>>

/**
 * The payouts of instruments holding alerts judge (ADR 0020), fetched once a Taipei day each; a
 * failure is kept as `null` and retried after {@link HISTORY_RETRY_MS}. Instruments no alert
 * needs are dropped.
 */
export async function refreshDividends(
  previous: AlertHistory,
  ids: readonly InstrumentId[],
  now: Date,
  fetch: FetchDividends,
): Promise<{ history: AlertHistory; changed: boolean }> {
  const day = taipeiDate(now)
  const next: AlertHistory['dividends'] = {}
  for (const id of ids) if (previous.dividends[id]) next[id] = previous.dividends[id]
  let changed = Object.keys(previous.dividends).length !== Object.keys(next).length
  const due = ids.filter((id) => {
    const entry = next[id]
    if (!entry || entry.day !== day) return true
    return entry.data === null && now.getTime() - entry.at >= HISTORY_RETRY_MS
  })
  if (due.length > 0) {
    changed = true
    let fetched: Partial<Record<InstrumentId, StoredDividends>> = {}
    try {
      fetched = await fetch(due)
    } catch (error) {
      console.warn('[tickside] dividends for holding alerts failed', error)
    }
    for (const id of due) next[id] = { day, at: now.getTime(), data: fetched[id] ?? null }
  }
  return { history: { ...previous, dividends: next }, changed }
}

/** How often post-close chip data is checked (the tick runs every 30 seconds). */
export const CHIPS_POLL_MS = 20 * 60_000
/**
 * From when a trading day's chip data is looked for, Taipei time. [Assumption] Nothing is out
 * earlier (T86 at about 15:00 still had none, data-sources); a check before publication costs one
 * request (the probe below), so starting early only costs a few.
 */
export const CHIPS_FROM = 14 * 60 + 30

export interface ChipFetchers {
  institutional: (
    ids: InstrumentId[],
  ) => Promise<Partial<Record<InstrumentId, InstitutionalSeries>>>
  margin: (ids: InstrumentId[]) => Promise<Partial<Record<InstrumentId, MarginSeries>>>
}

export interface ChipNeeds {
  institutional: readonly InstrumentId[]
  margin: readonly InstrumentId[]
}

/** The latest trading date whose chip data could be out by `now`. */
export function chipsWanted(now: Date, holidays: HolidayCalendar): string {
  const { date, minutes } = zonedClock(now, 'Asia/Taipei')
  return isTaiwanTradingDate(date, holidays) && minutes >= CHIPS_FROM
    ? date
    : previousTaiwanTradingDate(date, holidays)
}

/** Requests one chip check may make; the rest wait for the next tick (a 200-stock group). */
export const CHIP_REQUESTS_PER_CHECK = 40

const hhmm = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

/** When a trading date's data is overdue by `PUBLISHED_BY` (epoch ms). */
const overdueAt = (date: string, dueBy: number) => Date.parse(`${date}T${hhmm(dueBy)}:00+08:00`)

/**
 * Brings the chip data of post-close alerts up to the latest trading day (docs/plans/alerts-v2.md
 * D). Instruments without data are fetched at once. For the others, one of them (the most recent)
 * is asked first: until it has the wanted day the rest wait, so a check before publication costs
 * one request a level. Once the day is overdue (`PUBLISHED_BY`, or a later day has begun), each
 * lagging instrument is asked once more regardless, then only probed again, so a suspended stock
 * neither holds the others back nor costs a request every check. A failed request keeps the
 * previous data. At most {@link CHIP_REQUESTS_PER_CHECK} requests are made; `more` says whether
 * some were left for the next check. Instruments no alert needs are dropped.
 */
export async function refreshChips(
  previous: AlertHistory,
  needs: ChipNeeds,
  now: Date,
  holidays: HolidayCalendar,
  fetchers: ChipFetchers,
): Promise<{ history: AlertHistory; changed: boolean; more: boolean }> {
  const want = chipsWanted(now, holidays)
  const budget = { left: CHIP_REQUESTS_PER_CHECK, more: false }
  const institutional = await refreshChipLevel(
    previous.institutional,
    needs.institutional,
    want,
    overdueAt(want, PUBLISHED_BY.institutional),
    now,
    budget,
    fetchers.institutional,
  )
  const margin = await refreshChipLevel(
    previous.margin,
    needs.margin,
    want,
    overdueAt(want, PUBLISHED_BY.margin),
    now,
    budget,
    fetchers.margin,
  )
  return {
    history: { ...previous, institutional: institutional[0], margin: margin[0] },
    changed: institutional[1] || margin[1],
    more: budget.more,
  }
}

async function refreshChipLevel<T extends { date: string[] }>(
  previous: Partial<Record<InstrumentId, HistoryEntry<T>>>,
  ids: readonly InstrumentId[],
  want: string,
  overdue: number,
  now: Date,
  budget: { left: number; more: boolean },
  fetch: (ids: InstrumentId[]) => Promise<Partial<Record<InstrumentId, T>>>,
): Promise<[Partial<Record<InstrumentId, HistoryEntry<T>>>, boolean]> {
  const next: Partial<Record<InstrumentId, HistoryEntry<T>>> = {}
  for (const id of ids) if (previous[id]) next[id] = previous[id]
  let changed = Object.keys(previous).length !== Object.keys(next).length
  const lagging = ids.filter((id) => (next[id]?.day ?? '') < want)
  if (lagging.length === 0) return [next, changed]

  const record = (id: InstrumentId, series: T | undefined) => {
    const before = next[id]
    const day = series ? seriesDate(series) : null
    // Yahoo can serve an older day again just after publishing (data-sources §11): never go back.
    next[id] =
      series && day && day >= (before?.day ?? '')
        ? { day, at: now.getTime(), data: series }
        : { day: before?.day ?? '', at: now.getTime(), data: before?.data ?? null }
    changed = true
  }
  const get = async (wanted: InstrumentId[]) => {
    const batch = wanted.slice(0, budget.left)
    if (batch.length < wanted.length) budget.more = true
    budget.left -= batch.length
    if (batch.length === 0) return
    let results: Partial<Record<InstrumentId, T>> = {}
    try {
      results = await fetch(batch)
    } catch (error) {
      console.warn('[tickside] chip data for alerts failed', error)
    }
    for (const id of batch) record(id, results[id])
  }

  const fresh = lagging.filter((id) => !next[id]?.data)
  const waiting = lagging
    .filter((id) => next[id]?.data)
    .toSorted((a, b) => (next[b]!.day < next[a]!.day ? -1 : 1))
  // Overdue: ask each lagging one once since it became overdue.
  const unasked = now.getTime() >= overdue ? waiting.filter((id) => next[id]!.at < overdue) : []
  if (unasked.length > 0 || waiting.length === 0) {
    await get([...fresh, ...unasked])
    return [next, changed]
  }
  const probe = waiting[0]!
  await get([probe])
  const out = next[probe]!.day >= want
  await get(out ? [...fresh, ...waiting.slice(1)] : fresh)
  return [next, changed]
}
