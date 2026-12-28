import { isSourceError, SourceError } from '../data/http/errors'
import type { Listing } from '../data/sources/listings'
import { fetchTpexListings } from '../data/sources/tpex/listings'
import { fetchTwseListings } from '../data/sources/twse/listings'
import { fetchYahooCandles } from '../data/sources/yahoo/chart'
import type { Candle, CandlePeriod } from '../domain/candle'
import type { InstrumentId } from '../domain/instrument'
import { taipeiDate, type HolidayCalendar } from '../domain/market'
import {
  LISTING_VENUES,
  type ListingVenue,
  type MarketDay,
  type MarketDayStore,
} from '../domain/market-day'
import { latestDue, previousTaiwanTradingDate } from '../domain/publication'

import { fetchMarketDay, latestMarketDay } from './market-days'

/**
 * A year and a half of the whole market in seconds (ADR 0030). The exchanges give one day a
 * request, so 300 of them take a quarter of an hour; Yahoo gives 50 stocks a request, 40 in all
 * and 12 seconds at our own pace. Its closes are the exchanges' own (data-sources §2.1).
 */

const STOCKS_PER_REQUEST = 50
/** Fewer than the limiter lets through at once, so that quotes get their turn in between. */
const AT_ONCE = 6
/** A request usually takes a second; on 2026-12-28 there were hours of 5 to 10. */
const TIMEOUT_MS = 30_000
/** One request in forty that fails is asked for again rather than losing the other 39. */
const ATTEMPTS = 3
const RETRY_AFTER_MS = 1_000
/** So many stocks are enough to show something of. */
const FIRST = 500
/** Stocks that traded on the latest day but have no chart: more is a source in trouble. */
const MISSING_SHARE = 0.01
const MISSING_FEW = 2
/** Yahoo counts lots; the exchanges and {@link MarketDay} shares. */
const LOT = 1000

/** A stock's bars, and the first of its days on this exchange. */
export interface ListedBars {
  since: string
  bars: readonly Candle[]
}

/** Thousands of bars share a few hundred times, and formatting each of them takes a second. */
function dateReader() {
  const known = new Map<number, string>()
  return ({ time }: Candle) => {
    let date = known.get(time)
    if (date === undefined) {
      date = taipeiDate(new Date(time * 1000))
      known.set(time, date)
    }
    return date
  }
}

/**
 * One exchange's days out of its stocks' bars (by code), oldest first, before `end`. Not from
 * before a stock was listed: Yahoo has its 興櫃 prices too, or those of the other exchange, which
 * this exchange's own reports never had. Dates fewer than half of the stocks have are only named
 * (`partial`): a stock halted for months reaches further back than the rest.
 */
export function daysFromBars(
  venue: ListingVenue,
  stocks: ReadonlyMap<string, ListedBars>,
  end: string,
): { days: MarketDay[]; partial: Set<string> } {
  const dateOf = dateReader()
  const all = [...stocks]
  const byDate = new Map<string, Map<string, Candle>>()
  const listedOn = (date: string) => all.filter(([, { since }]) => since <= date).length
  for (const [code, { since, bars }] of all) {
    for (const bar of bars) {
      const date = dateOf(bar)
      if (date >= end || date < since) continue
      const day = byDate.get(date) ?? new Map<string, Candle>()
      day.set(code, bar)
      byDate.set(date, day)
    }
  }
  const isWhole = ([date, day]: [string, Map<string, Candle>]) => day.size * 2 >= listedOn(date)
  const { whole = [], partial = [] } = Object.groupBy([...byDate], (one) =>
    isWhole(one) ? 'whole' : 'partial',
  )
  const days = whole
    .toSorted(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, day]) => {
      const bars = [...day.values()]
      const column = (of: (bar: Candle) => number) => Float64Array.from(bars, of)
      return {
        venue,
        date,
        codes: [...day.keys()],
        open: column((bar) => bar.open),
        high: column((bar) => bar.high),
        low: column((bar) => bar.low),
        close: column((bar) => bar.close),
        volume: column((bar) => bar.volume * LOT),
        // Not given: what it was worth at the close, near enough to order by.
        turnover: column((bar) => bar.volume * LOT * bar.close),
      }
    })
  return { days, partial: new Set(partial.map(([date]) => date)) }
}

export interface ListedStock extends Listing {
  /** NT$ on the exchange's latest day; `null` when it did not trade, as a halted one. */
  turnover: number | null
}

export interface MarketFetchProgress {
  /** Stocks whose bars are in. */
  stocks: number
  total: number
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * Bars of every one of `stocks`, in the order given, several requests at a time through the
 * limiter. One that keeps failing stops the others, so nothing goes on once this call is over.
 */
export async function fetchWholeMarket(
  stocks: readonly ListedStock[],
  period: CandlePeriod,
  {
    signal,
    onBatch,
  }: {
    signal?: AbortSignal
    onBatch: (
      bars: readonly { stock: ListedStock; bars: readonly Candle[] }[],
      progress: MarketFetchProgress,
    ) => void
  },
): Promise<void> {
  const failure = new AbortController()
  const either = signal ? AbortSignal.any([signal, failure.signal]) : failure.signal
  const total = stocks.length

  const ask = async (batch: readonly ListedStock[], recheck: boolean, attempt = 1) => {
    either.throwIfAborted()
    try {
      return await fetchYahooCandles(
        batch.map(({ id }) => id),
        period,
        either,
        { timeoutMs: TIMEOUT_MS, recheck },
      )
    } catch (error) {
      // None of these has a chart, as those halted for long may not.
      if (isSourceError(error) && error.details.reason === 'unknown-instrument') return {}
      if (either.aborted || attempt >= ATTEMPTS) throw error
      await pause(RETRY_AFTER_MS * attempt)
      return ask(batch, recheck, attempt + 1)
    }
  }
  const fetchAll = async (list: readonly ListedStock[], recheck: boolean) => {
    let [next, done] = [0, 0]
    const unanswered: ListedStock[] = []
    const work = async () => {
      while (next < list.length) {
        const batch = list.slice(next, next + STOCKS_PER_REQUEST)
        next += batch.length
        const found: Partial<Record<InstrumentId, readonly Candle[]>> = await ask(batch, recheck)
        const bars = batch.flatMap((stock) => {
          const own = found[stock.id]
          if (own && own.length > 0) return [{ stock, bars: own }]
          unanswered.push(stock)
          return []
        })
        done += batch.length
        onBatch(bars, { stocks: recheck ? total : done, total })
      }
    }
    const workers = Array.from({ length: AT_ONCE }, () =>
      work().catch((error: unknown) => {
        failure.abort(error)
        throw error
      }),
    )
    await Promise.allSettled(workers)
    await Promise.all(workers)
    return unanswered
  }

  const unanswered = await fetchAll(stocks, false)
  // Yahoo sometimes says for a moment that it does not know fifty stocks it does.
  const traded = unanswered.filter(({ turnover }) => turnover !== null)
  const missing = traded.length > 0 ? await fetchAll(traded, true) : []
  if (missing.length > Math.max(MISSING_FEW, total * MISSING_SHARE)) {
    const codes = missing.map(({ code }) => code).slice(0, 10)
    throw new SourceError('http', 'yahoo', `no chart for ${missing.length} stocks: ${codes.join()}`)
  }
}

/**
 * Fills `store` with every trading day Yahoo has of both exchanges' common stocks; the price
 * adjustments are `fillMarketDays`'s, as they can take minutes. The latest day is the exchange's
 * own: for minutes after the close Yahoo has it for some stocks only. Days already saved stay. All
 * or nothing: days are saved once every stock is in, newest first, so that stopping halfway leaves
 * no gap. `onFirst` hands on what there is after the 500 most traded, to show meanwhile.
 */
export async function seedMarketDays({
  store,
  holidays,
  now = new Date(),
  signal,
  onProgress,
  onFirst,
}: {
  store: MarketDayStore
  holidays?: HolidayCalendar
  now?: Date
  signal?: AbortSignal
  onProgress?: (progress: MarketFetchProgress) => void
  onFirst?: (days: Readonly<Record<ListingVenue, MarketDay[]>>) => void
}): Promise<void> {
  const latest = latestMarketDay(now, holidays)
  const { stocks, lists } = await listCommonStocks(latest, holidays, signal)
  const bars: Record<ListingVenue, Map<string, ListedBars>> = { tse: new Map(), otc: new Map() }
  const madeOf = (venue: ListingVenue) => {
    const list = lists[venue]
    if (!list) return { days: [], partial: new Set<string>() }
    const { days, partial } = daysFromBars(venue, bars[venue], list.date)
    return { days: [...days, list], partial }
  }
  onProgress?.({ stocks: 0, total: stocks.length })
  let handedOn = false
  await fetchWholeMarket(stocks, 'd', {
    signal,
    onBatch: (batch, progress) => {
      for (const { stock, bars: own } of batch) {
        bars[stock.venue].set(stock.code, { since: stock.since, bars: own })
      }
      onProgress?.(progress)
      if (handedOn || progress.stocks < FIRST || progress.stocks >= progress.total) return
      handedOn = true
      onFirst?.({ tse: madeOf('tse').days, otc: madeOf('otc').days })
    },
  })

  const latestFinal = latestDue('marketDaysFinal', now, holidays)
  for (const venue of LISTING_VENUES) {
    const settled = await store.dates(venue)
    const { days, partial } = madeOf(venue)
    const own = new Map(days.map((day) => [day.date, day]))
    const [oldest, newest] = [days[0]?.date, days.at(-1)?.date]
    if (!oldest || !newest) continue
    // Every weekday the calendar has: one that no stock traded on was closed after all. One that
    // Yahoo has for some stocks only is left for the exchange to tell.
    for (let date = newest; date >= oldest; date = previousTaiwanTradingDate(date, holidays)) {
      signal?.throwIfAborted()
      if (settled.has(date)) continue
      const day = own.get(date)
      if (day) await store.saveDay(day, date <= latestFinal ? 'final' : 'early')
      else if (!partial.has(date)) await store.saveClosed(venue, date)
    }
  }
}

/**
 * The common stocks of both exchanges, the most traded on their latest day first, and that day's
 * reports. From the lists of companies, as the reports leave out those halted on the day, whose
 * history would then be missing for good.
 */
export async function listCommonStocks(
  latest: string,
  holidays?: HolidayCalendar,
  signal?: AbortSignal,
): Promise<{ stocks: ListedStock[]; lists: Record<ListingVenue, MarketDay | null> }> {
  const latestOf = async (venue: ListingVenue) => {
    // The latest may not be out yet, and the day before may have been closed after all.
    for (let date = latest, tries = 0; tries < 4; tries++) {
      const day = await fetchMarketDay(venue, date, signal)
      if (day) return day
      date = previousTaiwanTradingDate(date, holidays)
    }
    return null
  }
  const [tse, otc, ...listings] = await Promise.all([
    latestOf('tse'),
    latestOf('otc'),
    fetchTwseListings(signal),
    fetchTpexListings(signal),
  ])
  const lists = { tse, otc }
  const turnover = { tse: turnoverOf(tse), otc: turnoverOf(otc) }
  const stocks = listings
    .flat()
    .map((one): ListedStock => ({ ...one, turnover: turnover[one.venue].get(one.code) ?? null }))
  return { stocks: stocks.toSorted((a, b) => (b.turnover ?? -1) - (a.turnover ?? -1)), lists }
}

const turnoverOf = (day: MarketDay | null) =>
  new Map(
    (day?.codes ?? []).flatMap((code, row) => {
      const value = day!.turnover[row]!
      return value > 0 ? [[code, value] as const] : []
    }),
  )
