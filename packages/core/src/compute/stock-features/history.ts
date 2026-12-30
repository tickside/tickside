import type { Candle, DailyHistory } from '../../domain/candle'
import type {
  HolderWeek,
  StockBrokerDay,
  StockInstitutionalDay,
  StockMarginDay,
} from '../../domain/chips'
import type {
  CompanyEarnings,
  CompanyMonth,
  CompanyReport,
  MonthlyRevenue,
  Valuation,
} from '../../domain/fundamentals'
import { zonedClock } from '../../domain/market'
import type { PriceAdjustment } from '../../domain/market-day'
import type { Quote } from '../../domain/quote'
import type { RelativeMove } from '../relative-move'

/**
 * What is known of one security, one series per dataset, as columns: what every metric reads
 * (ADR 0027). A new kind of data is one entry in {@link DatasetColumns}, one in {@link CADENCE}
 * and a function making its series; what is already defined stays as it is.
 */
export interface DatasetColumns {
  /** On the price scale of the last day; `volume` is `null` where shares are not comparable. */
  prices: 'high' | 'low' | 'close' | 'volume'
  /** The day's move against the market and the sector (`compute/relative-move.ts`), ratios. */
  relative: 'ratio' | 'around' | 'expected' | 'excess' | 'times'
  /** Net buying, lots. */
  institutional: 'foreign' | 'trust'
  /** What foreigners hold of the shares issued, a ratio. */
  ownership: 'foreign'
  /** Margin balance, lots. */
  margin: 'balance'
  /** Bought and sold within the day, and all trading, lots; 1 for `allowed` when it may be. */
  dayTrades: 'lots' | 'volume' | 'allowed'
  /** Net buying of the day's top branches and all trading, lots. */
  brokers: 'net' | 'volume'
  /** Share held by holders of over 1,000 lots, a ratio. */
  holders: 'major'
  /** NT$. */
  revenue: 'revenue'
  /** Against the price, and what follows of the last four quarters; ratios but `pe`, `pb`. */
  valuation: 'pe' | 'pb' | 'dividendYield' | 'roe'
  /** Those four quarters' EPS against the four before: takes the prices of a year ago. */
  earnings: 'growth' | 'turned'
  /** The latest month's revenue and the year's so far against those before, ratios. */
  sales: 'mom' | 'yoy' | 'ytdYoy'
  /** The latest quarterly report, income of the year so far (`CompanyReport`). */
  report: 'eps' | 'grossMargin' | 'operatingMargin' | 'netMargin' | 'debtRatio' | 'currentRatio'
  /** NT$. */
  size: 'marketCap' | 'capital'
  /** The market value against a year's revenue. */
  worth: 'priceToSales'
}
export type DatasetId = keyof DatasetColumns

/**
 * `daily`: a day without a figure is unknown. `slow`: a week's or a month's figure holds until the
 * next one. A period (「連 4 週」) counts in the dataset's own steps.
 */
export const CADENCE: Readonly<Record<DatasetId, 'daily' | 'slow'>> = {
  prices: 'daily',
  relative: 'daily',
  institutional: 'daily',
  ownership: 'daily',
  margin: 'daily',
  dayTrades: 'daily',
  brokers: 'daily',
  holders: 'slow',
  revenue: 'slow',
  valuation: 'slow',
  earnings: 'slow',
  sales: 'slow',
  report: 'slow',
  size: 'slow',
  worth: 'slow',
}

export const DATASETS: readonly DatasetId[] = [
  'prices',
  'relative',
  'institutional',
  'ownership',
  'margin',
  'dayTrades',
  'brokers',
  'holders',
  'revenue',
  'valuation',
  'earnings',
  'sales',
  'report',
  'size',
  'worth',
]

/** `null` and `NaN` both mean no figure. */
export type Column = ArrayLike<number | null>
/** Oldest first. */
export type Series<D extends DatasetId> = { readonly date: readonly string[] } & {
  readonly [C in DatasetColumns[D]]: Column
} & (D extends 'prices'
    ? {
        readonly open?: Column
        /** The closes as traded, on no other day's price scale: for a price in dollars. */
        readonly traded?: Column
      }
    : D extends 'institutional'
      ? {
          /** Not rounded to whole lots, with all trading: for how much of it each group's was. */
          readonly exact?: Readonly<Record<'foreign' | 'trust' | 'total' | 'volume', Column>>
        }
      : D extends 'margin'
        ? {
            /** The rest of a day of margin trading (`MarketSheet`), of the whole market only. */
            readonly rest?: Readonly<
              Record<
                'limit' | 'marginable' | 'short' | 'shortLimit' | 'shortable' | 'offset',
                Column
              >
            >
          }
        : unknown)
/** A dataset left out or `null` is unknown, never "nothing happened". */
export type StockHistory = { readonly [D in DatasetId]?: Series<D> | null }

// ---------------------------------------------------------------------------------------------
// Prices

export type { DailyHistory }

/** Bars kept: a year's high, first in 20 days, for the day before the last too. */
export const BARS_KEPT = 275
/** Calendar days the price adjustments have to reach back to cover {@link BARS_KEPT} bars. */
export const ADJUSTMENT_CALENDAR_DAYS = 420
/** A price scale change this large is a split or a reduction: share counts changed as well. */
const RESCALED_SHARES = 0.15

/**
 * Daily candles (oldest first) with the security's own price adjustments; `null` without candles.
 * Yahoo's bars keep an ex-dividend as a fall (data-sources §2.1).
 */
export function dailyHistory(
  candles: readonly Candle[],
  adjustments: readonly PriceAdjustment[],
  timeZone: string,
): DailyHistory | null {
  const kept = candles.slice(-BARS_KEPT)
  if (kept.length === 0) return null
  const date = kept.map((bar) => zonedClock(new Date(bar.time * 1000), timeZone).date)
  return {
    date,
    high: kept.map((bar) => bar.high),
    low: kept.map((bar) => bar.low),
    close: kept.map((bar) => bar.close),
    volume: kept.map((bar) => bar.volume),
    rescales: adjustments
      .filter((event) => event.date > date[0]!)
      .map(({ date: on, before, reference }) => ({ date: on, factor: reference / before }))
      .toSorted((a, b) => a.date.localeCompare(b.date)),
  }
}

/** The part of a quote the last bar is made from. */
export type LiveQuote = Pick<
  Quote,
  'price' | 'prevClose' | 'high' | 'low' | 'volume' | 'limitUp' | 'limitDown'
>

/**
 * The history on its last day's price scale, with the live quote as the bar of its trading `day`.
 * `null` when that day cannot be judged: a quote older than the history, or a day whose price
 * scale changed ({@link isRescaled}) before the adjustment is known.
 *
 * `listed`: a security of a Taiwan exchange. Only their quotes count volume in the unit and over
 * the session of their daily bars, and only their price scale changes are ours to adjust for.
 */
export function priceSeries(
  history: DailyHistory,
  live: { quote: LiveQuote; day: string | null } | null,
  { listed }: { listed: boolean },
): Series<'prices'> | null {
  const { rescales } = history
  let { date, high, low, close, volume } = history
  const last = date.length - 1
  const { quote, day } = live ?? { quote: null, day: null }
  if (quote && quote.price !== null && day !== null) {
    if (day < date[last]!) return null
    const known = rescales.some((event) => event.date === day)
    if (listed && !known && isRescaled(quote)) return null
    const replaces = day === date[last]
    const end = replaces ? last : last + 1
    // A future's quote covers one session and its daily bar the night before too.
    const seen = replaces ? [high[last]!, low[last]!] : []
    const [top, bottom, traded] = [quote.high, quote.low, quote.volume]
    date = [...date.slice(0, end), day]
    high = [...high.slice(0, end), Math.max(top ?? quote.price, quote.price, ...seen)]
    low = [...low.slice(0, end), Math.min(bottom ?? quote.price, quote.price, ...seen)]
    close = [...close.slice(0, end), quote.price]
    volume = [...volume.slice(0, end), traded ?? 0]
  }
  return adjusted({ date, high, low, close, volume }, rescales, listed)
}

/** Prices on the last date's scale; volumes from before a change of the share count left out. */
export function adjusted(
  { date, open, high, low, close, volume }: Omit<DailyHistory, 'rescales'>,
  rescales: DailyHistory['rescales'],
  hasVolume = true,
): Series<'prices'> {
  const end = date.at(-1) ?? ''
  const events = rescales.filter((event) => event.date <= end)
  if (events.length === 0) {
    const own = { date, open, high, low, close, traded: close }
    return { ...own, volume: hasVolume ? volume : volume.map(() => null) }
  }
  const factors: number[] = date.map(() => 1)
  const shares: boolean[] = date.map(() => true)
  let next = events.length - 1
  let factor = 1
  let same = true
  for (let i = date.length - 1; i >= 0; i--) {
    for (; next >= 0 && events[next]!.date > date[i]!; next--) {
      factor *= events[next]!.factor
      same &&= Math.abs(events[next]!.factor - 1) <= RESCALED_SHARES
    }
    factors[i] = factor
    shares[i] = same
  }
  const scaled = (values: readonly number[]) => values.map((value, i) => value * factors[i]!)
  return {
    date,
    open: open && scaled(open),
    high: scaled(high),
    low: scaled(low),
    close: scaled(close),
    traded: close,
    volume: volume.map((value, i) => (hasVolume && shares[i] ? value : null)),
  }
}

/** Without price limits, a move this large is a split more likely than trading. */
const UNLIMITED_MOVE = 0.35
/** Limits are rounded to a tick, at most 1% of the price. */
const TICK_SLACK = 0.02
const EPSILON = 1e-9

/**
 * Whether the price scale of a Taiwan security changed today (ex-dividend, trading resumed after
 * a capital reduction, a split), read off the quote. Its previous close stays the last traded one
 * (verified 2026-12-22 on 1727, 4562 and 6924), but a limit is set from the reference price: one
 * of them is then not the usual share of the previous close away from it. That share is 10%, and
 * a multiple of it for a leveraged ETF (20% for 00631L), rounded towards the close, so a limit
 * beyond it is a sign by itself.
 */
export function isRescaled({ price, prevClose, limitUp, limitDown }: LiveQuote): boolean {
  if (limitUp === null || limitDown === null) {
    return price !== null && Math.abs(price / prevClose - 1) > UNLIMITED_MOVE
  }
  const share = Math.max(1, Math.round(((limitUp - limitDown) / (limitUp + limitDown)) * 10)) / 10
  const [up, down] = [limitUp / prevClose - 1, 1 - limitDown / prevClose]
  return [up, down].some((away) => away > share + EPSILON || away < share - TICK_SLACK)
}

// ---------------------------------------------------------------------------------------------
// The other datasets

/** One day's comparison; `ratio` is the stock's own move. */
export function relativeSeries(
  date: string,
  ratio: number,
  move: RelativeMove,
): Series<'relative'> {
  return {
    date: [date],
    ratio: [ratio],
    // The market, unless the stock leads it and only its peers are compared with.
    around: [move.market ?? move.peers ?? 0],
    expected: [move.expected],
    excess: [move.excess],
    times: [move.times],
  }
}

/** Days of chips to ask for: sixty five-day changes, and the day before to compare with. */
export const CHIP_DAYS = 66

const orNull = <T extends { date: readonly string[] }>(series: T) =>
  series.date.length > 0 ? series : null

export const institutionalSeries = (days: readonly StockInstitutionalDay[]) =>
  orNull({
    date: days.map((day) => day.date),
    foreign: days.map((day) => day.foreign.net),
    trust: days.map((day) => day.trust.net),
  })

export const marginSeries = (days: readonly StockMarginDay[]) =>
  orNull({
    date: days.map((day) => day.date),
    balance: days.map((day) => day.margin.balance),
  })

/** `volumes`: all trading by date, lots; `null` when it could not be had. */
export const brokerSeries = (
  days: readonly StockBrokerDay[],
  volumes: ReadonlyMap<string, number> | null,
) =>
  orNull<Series<'brokers'>>({
    date: days.map((day) => day.date),
    net: days.map((day) => day.net),
    volume: days.map((day) => volumes?.get(day.date) ?? null),
  })

/** `weeks` newest first; those without the figure (Yahoo skips some, an ETF has none) left out. */
export const holderSeries = (weeks: readonly HolderWeek[]) => {
  const known = weeks.filter((week) => week.majorRatio !== null).toReversed()
  return orNull<Series<'holders'>>({
    date: known.map((week) => week.date),
    major: known.map((week) => week.majorRatio),
  })
}

/**
 * `months` newest first, dated by when they were out: by the 10th of the next month at the latest,
 * and the newest by `today`, as it is here. Dating them by their own month would let a past day be
 * judged on revenue nobody knew yet.
 */
export const revenueSeries = (months: readonly MonthlyRevenue[], today: string) => {
  const known = months.toReversed()
  return orNull<Series<'revenue'>>({
    date: known.map(({ month }) => {
      const due = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 10))
        .toISOString()
        .slice(0, 10)
      return due < today ? due : today
    }),
    revenue: known.map(({ revenue }) => revenue),
  })
}

// ---------------------------------------------------------------------------------------------
// The company: one row each, the latest there is on `day`

/**
 * The exchanges work P/E out from the last four quarters, so that P/B over it is the return on
 * equity. They give no P/E to a company at a loss: it is neither cheap nor unknown, but beyond any
 * P/E, and below any return.
 */
export const valuationSeries = (
  day: string,
  { pe, pb, dividendYield }: Pick<Valuation, 'pe' | 'pb' | 'dividendYield'>,
): Series<'valuation'> => ({
  date: [day],
  pe: [pe ?? Infinity],
  pb: [pb],
  dividendYield: [dividendYield],
  roe: [pe === null ? -Infinity : pb === null ? null : pb / pe],
})

/**
 * To a profit from a loss is growth beyond any rate, and the other way a decline beyond any; a loss
 * after a loss is neither, as nobody says how large they were.
 */
function growthOf({ eps, before, sameShares }: Changed): number | null {
  if (!before) return null
  if (eps === null) return before.eps === null ? 0 : -Infinity
  if (before.eps === null) return Infinity
  return sameShares ? eps / before.eps - 1 : null
}
type Changed = Pick<CompanyEarnings, 'eps' | 'before' | 'sameShares'>
export function earningsSeries(day: string, change: Changed): Series<'earnings'> {
  const { eps, before } = change
  const turned = eps === null ? 0 : before ? Number(before.eps === null) : null
  return { date: [day], growth: [growthOf(change)], turned: [turned] }
}

export const salesSeries = (
  day: string,
  { mom, yoy, ytdYoy }: Pick<CompanyMonth, 'mom' | 'yoy' | 'ytdYoy'>,
): Series<'sales'> => ({ date: [day], mom: [mom], yoy: [yoy], ytdYoy: [ytdYoy] })

export const reportSeries = (
  day: string,
  report: Omit<CompanyReport, 'id' | 'quarter'>,
): Series<'report'> => ({
  date: [day],
  eps: [report.eps],
  grossMargin: [report.grossMargin],
  operatingMargin: [report.operatingMargin],
  netMargin: [report.netMargin],
  debtRatio: [report.debtRatio],
  currentRatio: [report.currentRatio],
})

interface Sized {
  shares: number | null
  capital: number | null
}
const marketCapOf = (close: number | null, shares: number | null) =>
  close === null || shares === null ? null : close * shares

export const sizeSeries = (
  day: string,
  close: number | null,
  { shares, capital }: Sized,
): Series<'size'> => ({ date: [day], marketCap: [marketCapOf(close, shares)], capital: [capital] })

/** A year's revenue is taken to go on as the months so far. */
export function worthSeries(
  day: string,
  close: number | null,
  { shares }: Pick<Sized, 'shares'>,
  { month, ytd }: Pick<CompanyMonth, 'month' | 'ytd'>,
): Series<'worth'> {
  const marketCap = marketCapOf(close, shares)
  const year = ytd === null ? null : (ytd / Number(month.slice(5, 7))) * 12
  return {
    date: [day],
    priceToSales: [marketCap === null || year === null || year <= 0 ? null : marketCap / year],
  }
}
