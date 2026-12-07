import type { AlertCondition } from '@/domain/alerts'
import { isIndex, venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf, zonedClock } from '@tickside/core/domain/market'
import { changeRatio, type Quote, type QuoteSample } from '@tickside/core/domain/quote'

import { amplitude } from '@tickside/core/compute/quote-metrics'

/**
 * The metric registry behind alert conditions (docs/plans/alerts-v2.md). Every metric declares
 * which instruments it applies to and computes its value from the live quote plus the samples the
 * background kept from earlier checks. New data levels (daily candles, chips) add fields to
 * {@link MetricContext} and metrics that use them; conditions and storage do not change.
 */

export type Sample = QuoteSample

export interface MetricContext {
  quote: Quote
  /** Earlier samples of the same trading day, oldest first (this check excluded). */
  history: readonly Sample[]
  now: number
}

export type MetricValue = number | boolean | null

export interface MetricDef {
  id: string
  /** `number` metrics compare with ≥ / ≤; `flag` metrics hold or not (events hold for one check). */
  type: 'number' | 'flag'
  /** Whether the metric means anything for this instrument (e.g. no price limits on indices). */
  appliesTo: (id: InstrumentId) => boolean
  /** `null` when the data to tell is missing (no trade yet, too little history). */
  evaluate: (context: MetricContext, params: Readonly<Record<string, number>>) => MetricValue
  /** Needs samples from earlier checks: unknown until the background has watched for a while. */
  needsHistory?: boolean
}

export function atLimitUp(quote: Quote): boolean {
  return quote.price !== null && quote.limitUp !== null && quote.price >= quote.limitUp
}

export function atLimitDown(quote: Quote): boolean {
  return quote.price !== null && quote.limitDown !== null && quote.price <= quote.limitDown
}

const all = () => true
/** Taiwan stocks and futures have daily price limits; indices and US stocks do not. */
const hasLimits = (id: InstrumentId) => venueOf(id) !== 'us' && !isIndex(id)
/** Index "volume" is in the source's own unit, not comparable with a threshold in lots. */
const hasVolume = (id: InstrumentId) => !isIndex(id)

/** Half a check interval: a sample counts as "N minutes ago" within this margin. */
const SAMPLE_TOLERANCE_MS = 15_000

const metrics: MetricDef[] = [
  { id: 'price', type: 'number', appliesTo: all, evaluate: ({ quote }) => quote.price },
  { id: 'change', type: 'number', appliesTo: all, evaluate: ({ quote }) => changeRatio(quote) },
  {
    id: 'gap',
    type: 'number',
    appliesTo: all,
    evaluate: ({ quote }) =>
      quote.open === null || quote.prevClose === 0 ? null : quote.open / quote.prevClose - 1,
  },
  {
    id: 'move',
    type: 'number',
    appliesTo: all,
    needsHistory: true,
    evaluate: ({ quote, history, now }, params) => {
      const minutes = params.minutes ?? 5
      if (quote.price === null) return null
      const cutoff = now - minutes * 60_000 + SAMPLE_TOLERANCE_MS
      const reference = history.findLast((sample) => sample.t <= cutoff && sample.price !== null)
      return reference?.price ? quote.price / reference.price - 1 : null
    },
  },
  { id: 'amplitude', type: 'number', appliesTo: all, evaluate: ({ quote }) => amplitude(quote) },
  {
    id: 'drawdown',
    type: 'number',
    appliesTo: all,
    evaluate: ({ quote }) =>
      quote.price === null || !quote.high ? null : 1 - quote.price / quote.high,
  },
  {
    id: 'rebound',
    type: 'number',
    appliesTo: all,
    evaluate: ({ quote }) =>
      quote.price === null || !quote.low ? null : quote.price / quote.low - 1,
  },
  {
    id: 'new-high',
    type: 'flag',
    appliesTo: all,
    needsHistory: true,
    evaluate: ({ quote, history }) => {
      const previous = history.at(-1)
      if (!previous || previous.high === null || quote.high === null) return null
      return quote.high > previous.high
    },
  },
  {
    id: 'new-low',
    type: 'flag',
    appliesTo: all,
    needsHistory: true,
    evaluate: ({ quote, history }) => {
      const previous = history.at(-1)
      if (!previous || previous.low === null || quote.low === null) return null
      return quote.low < previous.low
    },
  },
  { id: 'volume', type: 'number', appliesTo: hasVolume, evaluate: ({ quote }) => quote.volume },
  {
    id: 'at-limit-up',
    type: 'flag',
    appliesTo: hasLimits,
    evaluate: ({ quote }) => (quote.price === null ? null : atLimitUp(quote)),
  },
  {
    id: 'at-limit-down',
    type: 'flag',
    appliesTo: hasLimits,
    evaluate: ({ quote }) => (quote.price === null ? null : atLimitDown(quote)),
  },
  {
    id: 'limit-up-opened',
    type: 'flag',
    appliesTo: hasLimits,
    needsHistory: true,
    evaluate: ({ quote, history }) => {
      const previous = history.at(-1)
      if (!previous || quote.price === null) return null
      return previous.atLimitUp && !atLimitUp(quote)
    },
  },
  {
    // Lots queued to buy at the limit-up price while locked there; thinning queues precede an
    // opening. Market bids queue at the limit too, so they count (MIS, verified 2026-12-07).
    id: 'limit-up-bid',
    type: 'number',
    appliesTo: hasLimits,
    evaluate: ({ quote }) => {
      if (!atLimitUp(quote)) return null
      const queued = quote.bids.filter((l) => l.price === 'market' || l.price === quote.limitUp)
      return queued.length === 0 ? null : queued.reduce((sum, l) => sum + l.size, 0)
    },
  },
]

export const METRICS: ReadonlyMap<string, MetricDef> = new Map(metrics.map((m) => [m.id, m]))

export function metricValue(condition: AlertCondition, context: MetricContext): MetricValue {
  const metric = METRICS.get(condition.metric)
  if (!metric || !metric.appliesTo(context.quote.id)) return null
  return metric.evaluate(context, condition.params ?? {})
}

/** Whether one condition holds. Unknown metrics and missing data never hold. */
export function conditionHolds(condition: AlertCondition, context: MetricContext): boolean {
  const value = metricValue(condition, context)
  if (value === null) return false
  switch (condition.op) {
    case 'true':
      return value === true
    case 'gte':
      return typeof value === 'number' && condition.value !== undefined && value >= condition.value
    case 'lte':
      return typeof value === 'number' && condition.value !== undefined && value <= condition.value
    default:
      return false
  }
}

/** Whether every condition can be evaluated for this instrument. */
export function conditionsApply(conditions: readonly AlertCondition[], id: InstrumentId): boolean {
  return conditions.every((condition) => METRICS.get(condition.metric)?.appliesTo(id) ?? false)
}

export function sampleOf(quote: Quote, now: number): Sample {
  return {
    t: now,
    price: quote.price,
    high: quote.high,
    low: quote.low,
    atLimitUp: atLimitUp(quote),
  }
}

/** Samples older than this are dropped; covers the longest `move` window offered (15 min). */
export const SAMPLE_WINDOW_MS = 16 * 60_000

/**
 * The history after this check: today's samples (in the instrument's market time zone) within
 * the window, plus this one. A new trading day starts empty, so "new high" and "limit up opened"
 * never compare against yesterday.
 */
export function appendSample(
  id: InstrumentId,
  history: readonly Sample[],
  sample: Sample,
): Sample[] {
  const { timeZone } = marketOf(id)
  const day = zonedClock(new Date(sample.t), timeZone).date
  return [
    ...history.filter(
      (old) =>
        sample.t - old.t <= SAMPLE_WINDOW_MS &&
        old.t < sample.t &&
        zonedClock(new Date(old.t), timeZone).date === day,
    ),
    sample,
  ]
}

/** Earlier samples that belong to the same day as `now` (what a check may compare against). */
export function historyFor(id: InstrumentId, history: readonly Sample[], now: number): Sample[] {
  const { timeZone } = marketOf(id)
  const day = zonedClock(new Date(now), timeZone).date
  return history.filter(
    (sample) => sample.t < now && zonedClock(new Date(sample.t), timeZone).date === day,
  )
}
