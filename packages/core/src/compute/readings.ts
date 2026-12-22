import type { FuturesInstitutional, StockInstitutionalDay } from '../domain/chips'
import { changeOver, netStreak } from './chips'
import { percentileRank } from './derivatives'
import type { BreadthDay } from './market-breadth'
import { CHANGE_CHIP_DAYS, institutionalChanges, type FlowGroup } from './stock-changes'

/**
 * What a section's latest figures amount to, for a sentence above its table: the state, and how
 * unusual it is against its own history. Facts only, never what the price will do (ADR 0026).
 * Unlike the watchlist's changes these answer on an ordinary day too: the reader came to ask.
 */

/** Where a size sits among a year's, from the largest to the smallest. */
export type SizeLevel =
  | 'largest'
  | 'near-largest'
  | 'large'
  | 'middle'
  | 'small'
  | 'near-smallest'
  | 'smallest'

export interface FuturesReading {
  /** Of the net open interest. */
  side: 'long' | 'short' | 'flat'
  /** Contracts, without a sign. */
  contracts: number
  /**
   * The position against the year's days on the same side; `null` with too little history, too few
   * such days, or when flat.
   */
  level: SizeLevel | null
  /**
   * Over five trading days: the position grew or shrank by `contracts`, hardly moved, or was on
   * the other side of zero (or flat) then. `null` without five days before.
   */
  change5:
    | { kind: 'grew' | 'shrank'; contracts: number }
    | { kind: 'steady' }
    | { kind: 'turned' }
    | null
}

/** Trading days that still pass for a year; a year has about 245. */
const YEAR_MIN_DAYS = 200
/** Days on the same side that a size can be ranked among. */
const SIDE_MIN_DAYS = 60
/** A five-day change below this share of the usual one is no change worth a direction. */
const STEADY_SHARE = 0.25

function sizeLevel(rank: number): SizeLevel {
  if (rank >= 1) return 'largest'
  if (rank >= 0.9) return 'near-largest'
  if (rank >= 0.7) return 'large'
  if (rank > 0.3) return 'middle'
  if (rank > 0.1) return 'small'
  return rank > 0 ? 'near-smallest' : 'smallest'
}

/** Foreign investors' net TX open interest on the last of `history` (oldest first, a year). */
export function futuresReading(history: readonly FuturesInstitutional[]): FuturesReading | null {
  const nets = history.map((day) => day.foreign.openNet)
  const net = nets.at(-1)
  if (net === undefined) return null
  // Among its own side only: next to a year of longs, any short would be the most short.
  const sizes = nets.filter((value) => value * net > 0).map(Math.abs)
  const rank =
    nets.length >= YEAR_MIN_DAYS && sizes.length >= SIDE_MIN_DAYS
      ? percentileRank(sizes, Math.abs(net))
      : null
  const change = changeOver(nets, 5)
  const usual = median(nets.slice(5).map((value, i) => Math.abs(value - nets[i]!)))
  const change5 = (): FuturesReading['change5'] => {
    if (change === null) return null
    if (Math.sign(net - change) !== Math.sign(net)) return { kind: 'turned' }
    if (change === 0 || Math.abs(change) < STEADY_SHARE * usual) return { kind: 'steady' }
    return { kind: change * net > 0 ? 'grew' : 'shrank', contracts: Math.abs(change) }
  }
  return {
    side: net > 0 ? 'long' : net < 0 ? 'short' : 'flat',
    contracts: Math.abs(net),
    level: rank === null ? null : sizeLevel(rank),
    change5: change5(),
  }
}

export interface FlowReading {
  group: FlowGroup
  /** The latest day's; `none` when buying and selling came out even. */
  side: 'buy' | 'sell' | 'none'
  lots: number
  /** Days in a row on this side, and their sum in lots; every day given when `whole`. */
  run: { days: number; lots: number; whole: boolean }
  /**
   * The run that ended the day before, whatever ended it: the table below shows it, so it cannot
   * go unsaid (the watchlist's `flow-turn` is stricter). `whole`: it may have begun earlier.
   */
  ended: { side: 'buy' | 'sell'; days: number; whole: boolean } | null
  /** The largest day of sixty. */
  record: boolean
}

export interface InstitutionalReading {
  /** The groups with something to say, foreign first. */
  flows: FlowReading[]
  /** Both groups have something to say, and are on opposite sides. */
  opposed: boolean
  /** Whether there is enough history to say that a day passed no earlier one. */
  full: boolean
}

/** Days in a row that make a run worth saying. */
const RUN_DAYS = 3

/** What foreign investors and the trusts did in one stock lately; `null` without days. */
export function institutionalReading(
  days: readonly StockInstitutionalDay[],
): InstitutionalReading | null {
  const changes = institutionalChanges(days)?.changes
  if (!changes) return null
  const flows = (['foreign', 'trust'] as const).flatMap((group): FlowReading[] => {
    const nets = days.map((day) => day[group].net)
    const net = nets.at(-1)!
    const before = netStreak(nets.slice(0, -1))
    const over = before * net <= 0 && Math.abs(before) >= RUN_DAYS
    const record = changes.some((c) => c.kind === 'flow-record' && c.group === group)
    const run = Math.abs(netStreak(nets))
    if (!over && !record && run < RUN_DAYS) return []
    return [
      {
        group,
        side: net > 0 ? 'buy' : net < 0 ? 'sell' : 'none',
        lots: Math.abs(net),
        run: {
          days: run,
          lots: Math.abs(nets.slice(nets.length - run).reduce((total, value) => total + value, 0)),
          whole: run === nets.length,
        },
        ended: over
          ? {
              side: before > 0 ? 'buy' : 'sell',
              days: Math.abs(before),
              whole: Math.abs(before) === nets.length - 1,
            }
          : null,
        record,
      },
    ]
  })
  return {
    flows,
    opposed:
      flows.length === 2 &&
      flows.every((flow) => flow.side !== 'none') &&
      flows[0]!.side !== flows[1]!.side,
    full: days.length >= CHANGE_CHIP_DAYS,
  }
}

export type Direction = 'up' | 'down' | 'flat'

export interface BreadthReading {
  /** Trading days compared over. */
  span: number
  /** The average whose share is compared. */
  period: number
  /** The index's change, a ratio. */
  index: { change: number; direction: Direction }
  /** The share of stocks above the average, then and now. */
  share: { from: number; to: number; direction: Direction }
}

const BREADTH_SPAN = 20
const BREADTH_PERIOD = 20
/** Below these the index, or the share, went nowhere. */
const INDEX_DRIFT = 0.01
const SHARE_DRIFT = 0.1

const directionOf = (change: number, drift: number): Direction =>
  Math.abs(change) < drift ? 'flat' : change > 0 ? 'up' : 'down'

/**
 * Whether the index and the share of stocks above their 20-day average went the same way over 20
 * trading days. `closes` are the index's, one per day of `days` (oldest first). `null` while
 * either end is missing.
 */
export function breadthReading(
  days: readonly BreadthDay[],
  closes: readonly (number | null)[],
): BreadthReading | null {
  const now = days.length - 1
  const then = now - BREADTH_SPAN
  if (then < 0) return null
  const shareOf = (at: number) => {
    const line = days[at]!.lines.find((l) => l?.period === BREADTH_PERIOD)
    return line && line.above + line.below > 0 ? line.above / (line.above + line.below) : null
  }
  const [from, to] = [shareOf(then), shareOf(now)]
  const [before, close] = [closes[then] ?? null, closes[now] ?? null]
  if (from === null || to === null || before === null || close === null) return null
  const change = close / before - 1
  return {
    span: BREADTH_SPAN,
    period: BREADTH_PERIOD,
    index: { change, direction: directionOf(change, INDEX_DRIFT) },
    share: { from, to, direction: directionOf(to - from, SHARE_DRIFT) },
  }
}

function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}
