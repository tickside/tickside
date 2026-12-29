import { isSourceError } from '../data/http/errors'
import type { HolidayCalendar } from '../domain/market'
import type {
  AdjustmentRecord,
  DateState,
  DayChanges,
  ListingVenue,
  MarketDay,
  MarketDayStore,
  PriceAdjustment,
} from '../domain/market-day'
import { latestDue, nextTaiwanTradingDate, previousTaiwanTradingDate } from '../domain/publication'
import {
  fetchTpexAdjustments,
  fetchTpexDayChanges,
  fetchTpexMarketDay,
  TPEX_MARKET_DAYS_FROM,
} from '../data/sources/tpex/market-day'
import {
  fetchTwseAdjustments,
  fetchTwseDayChanges,
  fetchTwseMarketDay,
  TWSE_MARKET_DAYS_FROM,
} from '../data/sources/twse/market-day'

const SOURCES = {
  tse: { day: fetchTwseMarketDay, events: fetchTwseAdjustments, from: TWSE_MARKET_DAYS_FROM },
  otc: { day: fetchTpexMarketDay, events: fetchTpexAdjustments, from: TPEX_MARKET_DAYS_FROM },
} as const

/** The first day the exchange's report goes back to. */
export const marketDaysStart = (venue: ListingVenue) => SOURCES[venue].from

/** Every security's close and change on `date`; `null` when the exchange has nothing for it. */
export function fetchDayChanges(
  venue: ListingVenue,
  date: string,
  signal?: AbortSignal,
): Promise<DayChanges | null> {
  return (venue === 'tse' ? fetchTwseDayChanges : fetchTpexDayChanges)(date, signal)
}

/** Every security of one exchange on `date`; `null` when it has nothing for it. */
export const fetchMarketDay = (venue: ListingVenue, date: string, signal?: AbortSignal) =>
  SOURCES[venue].day(date, signal)

/** The latest trading day whose closes should be out by `now`. */
export const latestMarketDay = (now: Date, holidays?: HolidayCalendar) =>
  latestDue('marketDays', now, holidays)

const DAY_MS = 86_400_000
const shift = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)

/** Longest period asked of the adjustment reports at once: a year has timed out. */
const EVENT_SPAN_DAYS = 180
/** On a slow day half a year does too, while a month takes 27 seconds (2026-12-28). */
const SHORTEST_EVENT_SPAN_DAYS = 45

/**
 * Extends what is known to cover `from` through `to`, asking only for the dates outside it and for the
 * last date in it again (its events may have come out after it was asked), and saves after every
 * request round, so an interruption keeps what came.
 */
async function coverAdjustments(
  venue: ListingVenue,
  { from, to }: { from: string; to: string },
  store: MarketDayStore,
  signal?: AbortSignal,
  recheck = false,
): Promise<void> {
  const known = await store.adjustments(venue)
  // Nothing known yet: an empty period just after `to`, for the dates before it to extend, so that
  // the latest days are the first that can be used.
  let record: AdjustmentRecord = known ?? { from: shift(to, 1), to, events: [] }
  let longest = EVENT_SPAN_DAYS
  /** `run` with the longest span the exchange answers in time. */
  const patiently = async (run: () => Promise<AdjustmentRecord>): Promise<AdjustmentRecord> => {
    try {
      return await run()
    } catch (error) {
      const slow = isSourceError(error) && error.kind === 'timeout'
      if (!slow || longest <= SHORTEST_EVENT_SPAN_DAYS) throw error
      longest = Math.max(SHORTEST_EVENT_SPAN_DAYS, longest >> 1)
      return patiently(run)
    }
  }
  const add = async (span: { from: string; to: string }) => {
    const events = await SOURCES[venue].events(span, signal)
    const next = {
      from: span.from < record.from ? span.from : record.from,
      to: span.to > record.to ? span.to : record.to,
      events: [
        ...record.events.filter(({ date }) => date < span.from || date > span.to),
        ...events,
      ],
    }
    await store.saveAdjustments(venue, next)
    return next
  }
  if (recheck && known && known.to >= to) {
    try {
      record = await add({ from: to, to })
    } catch (error) {
      // The day is known as it was: no reason to fail what has everything it takes.
      signal?.throwIfAborted()
      if (!isSourceError(error)) throw error
    }
  }
  // Newer dates first, oldest to newest, so the record never has a hole in it.
  let newer = known ? known.to : from
  while (record.to < to) {
    record = await patiently(() => {
      const end = shift(newer, longest - 1)
      return add({ from: newer, to: end < to ? end : to })
    })
    newer = shift(record.to, 1)
  }
  while (record.from > from) {
    record = await patiently(() => {
      const end = shift(record.from, -1)
      const start = shift(end, 1 - longest)
      return add({ from: start > from ? start : from, to: end })
    })
  }
}

/**
 * One exchange's price adjustments, known for `from` through `to` at least: what `store` holds,
 * extended with what is missing. For whoever adjusts prices without needing the market's days.
 * `recheck` asks for `to` again though it is covered: its events may have come out since.
 */
export async function fillAdjustments(
  venue: ListingVenue,
  span: { from: string; to: string },
  store: MarketDayStore,
  { signal, recheck }: { signal?: AbortSignal; recheck?: boolean } = {},
): Promise<PriceAdjustment[]> {
  await coverAdjustments(venue, span, store, signal, recheck)
  return (await store.adjustments(venue))?.events ?? []
}

export interface FillProgress {
  /** Trading days of the `count` asked for that are saved. */
  saved: number
  count: number
}

export interface FillResult extends FillProgress {
  /**
   * The oldest day that should be out ({@link latestMarketDay}) but the exchange has nothing for
   * yet; ask again later. `null` when there is none.
   */
  awaiting: string | null
  /** The exchange's first day was reached: there is nothing older to ask for. */
  atStart: boolean
}

/** Extra trading days the adjustments reach back past `count`, for closures no calendar has. */
const CLOSURE_SLACK = 5

/** Trading days back from (and including) `date`. */
function daysBack(date: string, count: number, holidays?: HolidayCalendar): string {
  let day = date
  for (let i = 1; i < count; i++) day = previousTaiwanTradingDate(day, holidays)
  return day
}

/**
 * Makes `store` hold the latest `count` trading days of one exchange and the price adjustments
 * that span them, asking only for what is missing.
 *
 * - One request at a time: the exchange's limiter is first come, first served, so queueing them
 *   all would hold up every other request to that host for minutes.
 * - Except the adjustments, fetched alongside: TWSE can take 20 seconds over them. Days they do
 *   not reach yet are kept but not used ({@link loadMarketDays}).
 * - A failure of either rejects; what was saved before it stays, and the next call goes on from
 *   there.
 * - The saved days stay unbroken wherever it stops: days newer than the last one saved are added
 *   oldest first, then older ones newest first. Only a gap longer than `count` starts over from
 *   the latest day.
 * - A day saved before its volume was final is fetched again at the end, once it is.
 * - A date without data is recorded as closed (2026-10-23 was, though not on TWSE's schedule) only
 *   once a later day has data; until then it may just be late.
 */
export async function fillMarketDays({
  venue,
  count,
  store,
  holidays,
  now = new Date(),
  signal,
  askAgain = true,
  onProgress,
}: {
  venue: ListingVenue
  count: number
  store: MarketDayStore
  holidays?: HolidayCalendar
  now?: Date
  signal?: AbortSignal
  /** Not for one who has just asked for the adjustments. */
  askAgain?: boolean
  onProgress?: (progress: FillProgress) => void
}): Promise<FillResult> {
  const source = SOURCES[venue]
  const latest = latestMarketDay(now, holidays)
  const latestFinal = latestDue('marketDaysFinal', now, holidays)
  const settled = new Map(await store.dates(venue))
  /** Dates this call found nothing for, not yet known to be closed. */
  const empty = new Set<string>()

  /** `true` when `date` has data. */
  const ask = async (date: string): Promise<boolean> => {
    either.throwIfAborted()
    const day = await source.day(date, either)
    if (!day) {
      empty.add(date)
      return false
    }
    const state = date <= latestFinal ? 'final' : 'early'
    await store.saveDay(day, state)
    settled.set(date, state)
    return true
  }
  const close = async (date: string) => {
    await store.saveClosed(venue, date)
    settled.set(date, 'closed')
    empty.delete(date)
  }
  const report = () => {
    // Of the `count` days wanted, not of any `count` saved: catching up after a few days away
    // starts with those missing.
    let [days, saved, date] = [0, 0, latest]
    for (; days < count && date >= source.from; date = previousTaiwanTradingDate(date, holidays)) {
      if (settled.get(date) === 'closed' || empty.has(date)) continue
      days += 1
      if (settled.has(date)) saved += 1
    }
    onProgress?.({ saved, count })
  }
  report()

  const reach = daysBack(latest, count + CLOSURE_SLACK, holidays)
  const wantedFrom = reach > source.from ? reach : source.from
  // Whichever fails stops the other, so nothing goes on once this call is over.
  const failure = new AbortController()
  const either = signal ? AbortSignal.any([signal, failure.signal]) : failure.signal
  const stopping = (error: unknown): never => {
    failure.abort(error)
    throw error
  }
  // The latest day's events may come out after its closes. Until those are final they may still be
  // missing though the day was asked for.
  const recheck = askAgain && settled.get(latest) !== 'final'
  const covering = coverAdjustments(venue, { from: wantedFrom, to: latest }, store, either, recheck)
  const [, result] = await settleBoth(covering.catch(stopping), fillDays().catch(stopping))
  if (result.oldest) {
    await coverAdjustments(venue, { from: result.oldest, to: latest }, store, signal)
  }
  return {
    saved: result.saved,
    count,
    awaiting: [...empty].toSorted()[0] ?? null,
    atStart: result.saved < count,
  }

  async function fillDays(): Promise<{ saved: number; oldest: string | null }> {
    const newest = newestSaved(settled)
    if (newest && newest >= daysBack(latest, count, holidays)) {
      let date = nextTaiwanTradingDate(newest, holidays)
      for (; date <= latest; date = nextTaiwanTradingDate(date, holidays)) {
        if (settled.has(date) || !(await ask(date))) continue
        for (const earlier of empty) if (earlier < date) await close(earlier)
        report()
      }
    }

    let saved = 0
    let oldest: string | null = null
    let date = latest
    for (; saved < count && date >= source.from; date = previousTaiwanTradingDate(date, holidays)) {
      if (!settled.has(date) && !empty.has(date)) {
        if (await ask(date)) report()
        else if (saved > 0) await close(date)
      }
      if (!isSaved(settled.get(date))) continue
      saved += 1
      oldest = date
    }
    for (const [early, state] of settled) {
      if (state === 'early' && early <= latestFinal) await ask(early)
    }
    return { saved, oldest }
  }
}

/** Both results, or the first failure once both have ended. */
async function settleBoth<A, B>(a: Promise<A>, b: Promise<B>): Promise<[A, B]> {
  await Promise.allSettled([a, b])
  return Promise.all([a, b])
}

const isSaved = (state: DateState | undefined) => state === 'early' || state === 'final'

const newestSaved = (settled: ReadonlyMap<string, DateState>) => {
  let newest: string | null = null
  for (const [date, state] of settled) {
    if (isSaved(state) && (newest === null || date > newest)) newest = date
  }
  return newest
}

/**
 * The saved dates back from the newest, newest first, up to the first trading day that is
 * neither saved nor known to be closed: past a gap, "five days ago" would be the wrong day.
 */
function unbroken(
  settled: ReadonlyMap<string, DateState>,
  { count, holidays }: { count: number; holidays?: HolidayCalendar },
): string[] {
  const saved: string[] = []
  let date = newestSaved(settled)
  while (date && saved.length < count) {
    const state = settled.get(date)
    if (!state) break
    if (isSaved(state)) saved.push(date)
    date = previousTaiwanTradingDate(date, holidays)
  }
  return saved
}

/**
 * The latest saved days, at most `count`, oldest first, with their price adjustments: only days
 * without a gap between them and within the dates the adjustments are known for, so whatever is
 * computed from them is right even while {@link fillMarketDays} is still at work.
 *
 * `unadjusted`: days the adjustments are not known for as well, for one who says so; `adjusted`
 * tells whether there are any.
 */
export async function loadMarketDays({
  venue,
  count,
  store,
  holidays,
  unadjusted = false,
}: {
  venue: ListingVenue
  count: number
  store: MarketDayStore
  holidays?: HolidayCalendar
  unadjusted?: boolean
}): Promise<{ days: MarketDay[]; adjustments: PriceAdjustment[]; adjusted: boolean }> {
  const [settled, record] = await Promise.all([store.dates(venue), store.adjustments(venue)])
  const saved = unbroken(settled, { count, holidays })
  const known = saved.filter((date) => record && date >= record.from && date <= record.to)
  const dates = unadjusted ? saved : known
  const [newest, oldest] = [dates[0], dates.at(-1)]
  const [adjustments, adjusted] = [record?.events ?? [], known.length === dates.length]
  if (!newest || !oldest) return { days: [], adjustments, adjusted }
  return { days: await store.days(venue, oldest, newest), adjustments, adjusted }
}
