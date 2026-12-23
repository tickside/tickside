import {
  relativeMove,
  type CompanionMoves,
  type RelativeMove,
  type RelativeReference,
} from '../relative-move'
import { holds, latestDayOf, valueOn, type Condition } from './condition'
import { FEATURES, slotsOf } from './features'
import {
  priceSeries,
  relativeSeries,
  type DailyHistory,
  type LiveQuote,
  type StockHistory,
} from './history'
import { METRICS, type Params, type Unit } from './metrics'

/** A security's prices with the live quote in them, and how the day compares. */
export interface PriceDay {
  /** The trading day judged: the quote's, or the last bar's when there is no trade yet. */
  date: string
  history: Pick<StockHistory, 'prices' | 'relative'>
  /** The day against the market and the sector; `null` when there is nothing to compare with. */
  against: RelativeMove | null
  /** The market's or the peers' moves of that day are still to come. */
  uncompared: boolean
}

/**
 * `null` when the day cannot be judged ({@link priceSeries}), or there is no day before it.
 * `relative`: what the stock usually shares with its market and sector, and their moves now.
 */
export function priceDay(
  daily: DailyHistory,
  { quote, day }: { quote: LiveQuote; day: string | null },
  {
    listed,
    relative,
  }: { listed: boolean; relative?: { reference: RelativeReference; today: CompanionMoves } },
): PriceDay | null {
  const prices = priceSeries(daily, { quote, day }, { listed })
  const [since, date] = prices?.date.slice(-2) ?? []
  if (!prices || since === undefined || date === undefined) return null
  const [before, close] = [
    prices.close[prices.close.length - 2]!,
    prices.close[prices.close.length - 1]!,
  ]
  const ratio = close / before - 1
  const live = quote.price !== null && day !== null
  const compared = relative
    ? relativeMove(relative.reference, live ? relative.today : null, { ratio, since, date })
    : null
  const against = compared === 'waiting' ? null : compared
  return {
    date,
    history: { prices, relative: against && relativeSeries(date, ratio, against) },
    against,
    uncompared: compared === 'waiting',
  }
}

/** A feature a surface looks for, in its own order of importance. */
export interface Wanted {
  feature: string
  slots?: Params
  /** Only when it did not hold on any of so many days before: news rather than a state. */
  quiet?: number
  /** Of those with the same one, only the first found: a year's high is a 60-day one too. */
  once?: string
}

export interface FoundFact {
  label: string
  metric: string
  unit: Unit
  value: number | null
}

export interface Found {
  id: string
  /** Its place among those wanted: the smaller, the more it matters to the surface. */
  rank: number
  name: string
  side: 'up' | 'down' | 'none'
  family: string
  slots: Params
  /** The latest day all it reads is there for. */
  date: string
  /** It did not hold the day before. */
  isNew: boolean
  facts: FoundFact[]
}

/** Those of `wanted` that hold on the latest day of their data, in the order wanted. */
export function findFeatures(history: StockHistory, wanted: readonly Wanted[]): Found[] {
  const said = new Set<string>()
  return wanted.flatMap(({ feature: id, slots: given, quiet, once }, rank) => {
    const feature = FEATURES.get(id)
    if (!feature || (once !== undefined && said.has(once))) return []
    const condition: Condition = { feature: id, slots: given }
    const date = latestDayOf(condition, history)
    if (date === null || holds(condition, history, date) !== true) return []
    const earlier = (n: number): Condition => ({ before: 1, of: { within: n, of: condition } })
    // Too little history to have seen one is not one seen.
    if (quiet && holds(earlier(quiet), history, date) === true) return []
    if (once !== undefined) said.add(once)
    const slots = slotsOf(feature, given)
    return [
      {
        id,
        rank,
        name: feature.name(slots),
        side: feature.side,
        family: feature.family,
        slots,
        date,
        isNew: holds(earlier(1), history, date) !== true,
        facts: feature.facts(slots).map((fact) => ({
          label: fact.label,
          metric: fact.metric,
          unit: METRICS.get(fact.metric)!.unit,
          value: valueOn(fact, history, date, fact.before),
        })),
      },
    ]
  })
}
