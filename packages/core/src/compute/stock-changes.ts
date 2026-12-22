import type { Candle } from '../domain/candle'
import type { StockInstitutionalDay, StockMarginDay } from '../domain/chips'
import { zonedClock } from '../domain/market'
import type { PriceAdjustment } from '../domain/market-day'
import type { Quote } from '../domain/quote'
import { netStreak } from './chips'
import {
  relativeMove,
  type CompanionMoves,
  type RelativeMove,
  type RelativeReference,
} from './relative-move'

/**
 * What is out of the ordinary for one security today, against its own history (ADR 0026): only
 * changes of state and rare sizes, never a standing state (「在月線之上」) or a view on what comes
 * next. The thresholds aim at silence: about four securities in five have nothing on a given day.
 *
 * `follows`: most of the day's move is the stock's usual share of its market's and sector's.
 */
export type StockChange =
  /** Closed on the other side of its average after `MA_CROSS` days on one side. */
  | { kind: 'ma-cross'; days: 20 | 60; side: 'up' | 'down'; follows?: true }
  /** The first new high or low of the span in {@link EXTREME_QUIET_DAYS} days. */
  | { kind: 'extreme'; span: '60d' | '1y'; side: 'high' | 'low'; follows?: true }
  /** A move its market and sector do not account for, `times` the usual unexplained one. */
  | ({ kind: 'relative'; ratio: number } & RelativeMove)
  /**
   * A move of `times` its usual daily one (the standard deviation of 60 days): for what has no
   * market and sector to compare with.
   */
  | { kind: 'move'; ratio: number; times: number }
  /** Volume of `times` its 20-day average. */
  | { kind: 'volume'; times: number }
  /** Net buying turned to selling, or the reverse, after `after` days in a row. */
  | { kind: 'flow-turn'; group: FlowGroup; side: 'buy' | 'sell'; after: number }
  /** The largest net buying or selling of 60 days; lots, positive. */
  | { kind: 'flow-record'; group: FlowGroup; side: 'buy' | 'sell'; lots: number }
  /** The margin balance's largest five-day change of 60 days; lots, positive. */
  | { kind: 'margin-record'; side: 'up' | 'down'; lots: number }

export type FlowGroup = 'foreign' | 'trust'

/** Days spent on one side of the average before leaving it counts as crossing. */
const MA_CROSS = [
  { days: 60, held: 20 },
  { days: 20, held: 10 },
] as const
const EXTREME_QUIET_DAYS = 20
/** Bars a year's high or low looks back over, and the fewest that still count as a year. */
const YEAR_BARS = 249
const YEAR_MIN_BARS = 240
const MOVE_DAYS = 60
const MOVE_TIMES = 2.5
const VOLUME_DAYS = 20
const VOLUME_TIMES = 2.5
/** A price scale change this large is a split or a reduction: share counts changed as well. */
const RESCALED_SHARES = 0.15

const FLOW_DAYS = 60
const FLOW_TURN_AFTER = 5
/** Days in a row that make a run worth showing; five are an ordinary week for foreign investors. */
const FLOW_RUN_DAYS = 8
const MARGIN_SPAN = 5
/** Days of chips the changes need: 60 five-day changes, and the five days before the first. */
export const CHANGE_CHIP_DAYS = FLOW_DAYS + MARGIN_SPAN

/** Bars kept: a year, and the quiet days before it, for whichever day is judged. */
const BARS_KEPT = YEAR_BARS + EXTREME_QUIET_DAYS + 2
/** Calendar days the price adjustments have to reach back to cover {@link BARS_KEPT} bars. */
export const CHANGE_HISTORY_CALENDAR_DAYS = 420

const EPSILON = 1e-9
/** Prices are money with a few decimals; adjusting them leaves float dust. */
const side = (a: number, b: number): -1 | 0 | 1 =>
  Math.abs(a - b) <= EPSILON * Math.max(Math.abs(a), Math.abs(b)) ? 0 : a > b ? 1 : -1

interface Bar {
  date: string
  high: number
  low: number
  close: number
  volume: number
}

/**
 * The days before the one judged, reduced to what the rules read, so a watchlist's worth is small
 * enough to cache. Prices are on the scale of `date`, the last of those days.
 */
export interface PriceBasis {
  date: string
  close: number
  /** Per {@link MA_CROSS}: the sum of the `days − 1` closes, and the side held until now (0: none). */
  averages: { days: 20 | 60; sum: number; held: -1 | 0 | 1 }[]
  /** The highs and lows to pass; `null` when passed within the quiet days, or too little history. */
  extremes: { span: '60d' | '1y'; high: number | null; low: number | null }[]
  /** Standard deviation of the daily returns. */
  deviation: number | null
  volume: number | null
}

/** A security's daily history, reduced for {@link priceChanges} whichever day the quote is of. */
export interface ChangeReference {
  last: Bar
  /** For a quote (or no quote) of the last bar's day. */
  beforeLast: PriceBasis | null
  /** For a quote of a later day. */
  throughLast: PriceBasis | null
  /** Scale changes after `beforeLast`: the multiplier for the prices before each date. */
  rescales: { date: string; factor: number }[]
}

/**
 * Reduces daily candles (as traded, oldest first) and the security's own price adjustments.
 * `null` without candles. Adjusting matters: Yahoo's bars keep an ex-dividend as a fall
 * (verified 2026-12-22, data-sources §2.1), which would read as breaking an average or a low.
 */
export function changeReference(
  candles: readonly Candle[],
  adjustments: readonly PriceAdjustment[],
  timeZone: string,
): ChangeReference | null {
  const bars = candles.slice(-BARS_KEPT).map((bar): Bar => ({
    date: zonedClock(new Date(bar.time * 1000), timeZone).date,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    volume: bar.volume,
  }))
  const last = bars.at(-1)
  if (!last) return null
  const events = adjustments
    .map(({ date, before, reference }) => ({ date, factor: reference / before }))
    .toSorted((a, b) => a.date.localeCompare(b.date))
  const previous = bars.at(-2)
  return {
    last,
    beforeLast: basisOf(bars.slice(0, -1), events),
    throughLast: basisOf(bars, events),
    rescales: events.filter(({ date }) => !previous || date > previous.date),
  }
}

function basisOf(
  raw: readonly Bar[],
  events: readonly { date: string; factor: number }[],
): PriceBasis | null {
  const last = raw.at(-1)
  if (!last) return null
  const bars = raw.map((bar): Bar => {
    let factor = 1
    for (const event of events) {
      if (event.date > bar.date && event.date <= last.date) factor *= event.factor
    }
    return {
      ...bar,
      high: bar.high * factor,
      low: bar.low * factor,
      close: bar.close * factor,
    }
  })
  const closes = bars.map((bar) => bar.close)
  const highs = bars.map((bar) => bar.high)
  const lows = bars.map((bar) => bar.low)
  const from = bars.at(-VOLUME_DAYS)?.date
  const reshared = events.some(
    ({ date, factor }) =>
      from !== undefined &&
      date > from &&
      date <= last.date &&
      Math.abs(factor - 1) > RESCALED_SHARES,
  )
  return {
    date: last.date,
    close: last.close,
    averages: MA_CROSS.flatMap(({ days, held }) =>
      closes.length < days - 1
        ? []
        : [{ days, sum: sum(closes.slice(1 - days)), held: heldSide(closes, days, held) }],
    ),
    extremes: [
      {
        span: '1y' as const,
        high: extremeToPass(highs, YEAR_BARS, YEAR_MIN_BARS, 1),
        low: extremeToPass(lows, YEAR_BARS, YEAR_MIN_BARS, -1),
      },
      {
        span: '60d' as const,
        high: extremeToPass(highs, 59, 59, 1),
        low: extremeToPass(lows, 59, 59, -1),
      },
    ],
    deviation: deviationOf(closes),
    volume:
      bars.length < VOLUME_DAYS || reshared
        ? null
        : sum(bars.slice(-VOLUME_DAYS).map((bar) => bar.volume)) / VOLUME_DAYS,
  }
}

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0)

/** The side of its `days`-day average every one of the last `held` closes was on; 0 when mixed. */
function heldSide(closes: readonly number[], days: number, held: number): -1 | 0 | 1 {
  if (closes.length < days + held - 1) return 0
  let common: -1 | 0 | 1 = 0
  for (let i = 0; i < held; i++) {
    const end = closes.length - i
    const on = side(closes[end - 1]!, sum(closes.slice(end - days, end)) / days)
    if (on === 0 || (i > 0 && on !== common)) return 0
    common = on
  }
  return common
}

/**
 * The highest (`sign` 1) or lowest (−1) of the last `span` values, for the next day to pass;
 * `null` when one of the last {@link EXTREME_QUIET_DAYS} days passed its own span already.
 */
function extremeToPass(
  values: readonly number[],
  span: number,
  least: number,
  sign: 1 | -1,
): number | null {
  if (values.length < least) return null
  const best = (end: number) => {
    let found = -Infinity
    for (let i = Math.max(0, end - span); i < end; i++) found = Math.max(found, sign * values[i]!)
    return found
  }
  for (let i = 1; i <= EXTREME_QUIET_DAYS; i++) {
    const day = values.length - i
    // Too little before that day to say it was an extreme.
    if (day < least) break
    if (side(sign * values[day]!, best(day)) > 0) return null
  }
  return sign * best(values.length)
}

function deviationOf(closes: readonly number[]): number | null {
  if (closes.length <= MOVE_DAYS) return null
  const recent = closes.slice(-MOVE_DAYS - 1)
  const returns = recent.slice(1).map((close, i) => close / recent[i]! - 1)
  const mean = sum(returns) / returns.length
  const deviation = Math.sqrt(sum(returns.map((r) => (r - mean) ** 2)) / returns.length)
  return deviation > 0 ? deviation : null
}

/** The part of a quote the price rules read. */
export type ChangeQuote = Pick<
  Quote,
  'price' | 'prevClose' | 'high' | 'low' | 'volume' | 'limitUp' | 'limitDown'
>

export interface PriceChanges {
  /** The trading day judged. */
  date: string
  changes: StockChange[]
  /** The market's or the peers' moves of that day are still to come: a `move` may be theirs. */
  uncompared?: true
}

/**
 * The day's price and volume changes: of the quote's trading `day`, or of the last bar's when
 * there is no trade yet. `null` when the day cannot be judged: no history, a quote older than the
 * history, or a day its price scale changed ({@link isRescaled}) without the adjustment known yet.
 *
 * `listed`: a security of a Taiwan exchange. Only their quotes count volume in the unit and over the
 * session of their daily bars, and only their price scale changes are ours to adjust for.
 * `relative`: what the stock usually shares with its market and sector, and their moves now.
 */
export function priceChanges(
  reference: ChangeReference,
  quote: ChangeQuote | null,
  day: string | null,
  {
    listed,
    relative,
  }: { listed: boolean; relative?: { reference: RelativeReference; today: CompanionMoves } },
): PriceChanges | null {
  const { last } = reference
  let date = last.date
  let basis = reference.beforeLast
  let today: Omit<Bar, 'date'> = last
  let live = false
  if (quote && quote.price !== null && day !== null) {
    if (day < last.date) return null
    if (day > last.date) basis = reference.throughLast
    date = day
    live = true
    // A future's quote covers one session and its daily bar the night before too.
    const seen = day === last.date ? [last.high, last.low] : []
    today = {
      close: quote.price,
      high: Math.max(quote.high ?? quote.price, quote.price, ...seen),
      low: Math.min(quote.low ?? quote.price, quote.price, ...seen),
      volume: quote.volume ?? 0,
    }
  }
  if (!basis) return null

  const since = basis.date
  const rescales = reference.rescales.filter((event) => event.date > since && event.date <= date)
  const known = rescales.some((event) => event.date === date)
  if (listed && quote && date === day && !known && isRescaled(quote)) {
    return null
  }
  const factor = rescales.reduce((product, event) => product * event.factor, 1)
  const ratio = today.close / (basis.close * factor) - 1
  const compared = relative
    ? relativeMove(relative.reference, live ? relative.today : null, { ratio, since, date })
    : null
  const against = compared === 'waiting' ? null : compared
  const own = against !== null && against.times >= MOVE_TIMES
  /** Whether a change in this direction is the market's and the sector's more than its own. */
  const follows = (direction: 1 | -1): { follows?: true } =>
    against && !own && direction * ratio > 0 && direction * against.expected >= Math.abs(ratio) / 2
      ? { follows: true }
      : {}

  const changes: StockChange[] = []
  for (const span of basis.extremes) {
    // A year's extreme is a 60-day one too: said once, as the rarer.
    const said = (s: 'high' | 'low') => changes.some((c) => c.kind === 'extreme' && c.side === s)
    if (span.high !== null && side(today.high, span.high * factor) > 0 && !said('high')) {
      changes.push({ kind: 'extreme', span: span.span, side: 'high', ...follows(1) })
    }
    if (span.low !== null && side(today.low, span.low * factor) < 0 && !said('low')) {
      changes.push({ kind: 'extreme', span: span.span, side: 'low', ...follows(-1) })
    }
  }
  for (const { days, sum: prior, held } of basis.averages) {
    const now = side(today.close, (prior * factor + today.close) / days)
    if (held !== 0 && now === -held) {
      changes.push({
        kind: 'ma-cross',
        days,
        side: now > 0 ? 'up' : 'down',
        ...follows(now > 0 ? 1 : -1),
      })
    }
  }
  if (against) {
    if (own) changes.push({ kind: 'relative', ratio, ...against })
  } else if (basis.deviation !== null && Math.abs(ratio) >= MOVE_TIMES * basis.deviation) {
    changes.push({ kind: 'move', ratio, times: Math.abs(ratio) / basis.deviation })
  }
  const reshared = Math.abs(factor - 1) > RESCALED_SHARES
  if (listed && !reshared && basis.volume && today.volume >= VOLUME_TIMES * basis.volume) {
    changes.push({ kind: 'volume', times: today.volume / basis.volume })
  }
  return { date, changes, ...(compared === 'waiting' && { uncompared: true }) }
}

/** Without price limits, a move this large is a split more likely than trading. */
const UNLIMITED_MOVE = 0.35
/** Limits are rounded to a tick, at most 1% of the price. */
const TICK_SLACK = 0.02

/**
 * Whether the price scale of a Taiwan security changed today (ex-dividend, trading resumed after
 * a capital reduction, a split), read off the quote. Its previous close stays the last traded one
 * (verified 2026-12-22 on 1727, 4562 and 6924), but a limit is set from the reference price: one
 * of them is then not the usual share of the previous close away from it. That share is 10%, and
 * a multiple of it for a leveraged ETF (20% for 00631L), rounded towards the close, so a limit
 * beyond it is a sign by itself.
 */
export function isRescaled({ price, prevClose, limitUp, limitDown }: ChangeQuote): boolean {
  if (limitUp === null || limitDown === null) {
    return price !== null && Math.abs(price / prevClose - 1) > UNLIMITED_MOVE
  }
  const share = Math.max(1, Math.round(((limitUp - limitDown) / (limitUp + limitDown)) * 10)) / 10
  const [up, down] = [limitUp / prevClose - 1, 1 - limitDown / prevClose]
  return [up, down].some((away) => away > share + EPSILON || away < share - TICK_SLACK)
}

/** Net buying or selling `days` in a row, up to the latest day. */
export interface FlowRun {
  group: FlowGroup
  side: 'buy' | 'sell'
  days: number
  /** The net of those days in lots, positive. */
  lots: number
  /** Every day given is in it, so it may have begun earlier. */
  whole: boolean
}

/** Changes in a post-close dataset, and the day they are of. */
export interface ChipChanges {
  date: string
  changes: StockChange[]
  /**
   * Long runs still going (institutional only). A standing state, so not one of the `changes`: the
   * watchlist would repeat it every day, while a page about the one stock can show it.
   */
  runs?: FlowRun[]
}

const FLOW_GROUPS: readonly FlowGroup[] = ['foreign', 'trust']

/** The latest day's institutional changes; `null` without days (oldest first). */
export function institutionalChanges(days: readonly StockInstitutionalDay[]): ChipChanges | null {
  const last = days.at(-1)
  if (!last) return null
  const changes: StockChange[] = []
  const runs: FlowRun[] = []
  for (const group of FLOW_GROUPS) {
    const all = days.map((day) => day[group].net)
    const streak = netStreak(all)
    const length = Math.abs(streak)
    if (length >= FLOW_RUN_DAYS) {
      runs.push({
        group,
        side: streak > 0 ? 'buy' : 'sell',
        days: length,
        lots: Math.abs(sum(all.slice(-length))),
        whole: length === all.length,
      })
    }
    const nets = days.slice(-FLOW_DAYS).map((day) => day[group].net)
    const net = nets.at(-1)!
    if (net === 0) continue
    const direction = net > 0 ? 'buy' : 'sell'
    const sizes = nets.slice(0, -1).map(Math.abs)
    const before = netStreak(nets.slice(0, -1))
    // A few lots the other way do not end a run: the turn has to be at least an ordinary day.
    if (
      Math.abs(before) >= FLOW_TURN_AFTER &&
      Math.sign(before) !== Math.sign(net) &&
      Math.abs(net) >= median(sizes.filter((size) => size > 0))
    ) {
      changes.push({ kind: 'flow-turn', group, side: direction, after: Math.abs(before) })
    }
    if (nets.length === FLOW_DAYS && Math.abs(net) > Math.max(...sizes)) {
      changes.push({ kind: 'flow-record', group, side: direction, lots: Math.abs(net) })
    }
  }
  return { date: last.date, changes, ...(runs.length > 0 && { runs }) }
}

/** The latest day's margin changes; `null` without days (oldest first). */
export function marginChanges(days: readonly StockMarginDay[]): ChipChanges | null {
  const last = days.at(-1)
  if (!last) return null
  const balances = days.slice(-CHANGE_CHIP_DAYS).map((day) => day.margin.balance)
  const moves = balances.slice(MARGIN_SPAN).map((balance, i) => balance - balances[i]!)
  const move = moves.at(-1)
  const sizes = moves.map(Math.abs)
  // Said on the day it becomes the largest, not again on each day it grows further.
  const largest = (upTo: number) => sizes[upTo]! > Math.max(0, ...sizes.slice(0, upTo))
  if (
    move === undefined ||
    moves.length < FLOW_DAYS ||
    !largest(moves.length - 1) ||
    largest(moves.length - 2)
  ) {
    return { date: last.date, changes: [] }
  }
  return {
    date: last.date,
    changes: [{ kind: 'margin-record', side: move > 0 ? 'up' : 'down', lots: Math.abs(move) }],
  }
}

function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}
