import type { AlertCondition } from '@/domain/alerts'
import { isIndex, venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { marketDate, marketOf, taipeiDate, zonedClock } from '@tickside/core/domain/market'
import { changeRatio, type Quote, type QuoteSample } from '@tickside/core/domain/quote'

import { volumeRatio, type IntradayProfile } from '@tickside/core/compute/intraday-profile'
import {
  holds,
  valueOn,
  type Condition,
  type MetricRef,
} from '@tickside/core/compute/stock-features/condition'
import {
  priceSeries,
  type DailyHistory,
  type Series,
  type StockHistory,
} from '@tickside/core/compute/stock-features/history'
import { amplitude } from '@tickside/core/compute/quote-metrics'
import { replayPosition, valuePosition } from '@tickside/core/compute/positions'
import type { DividendPayout } from '@tickside/core/domain/fundamentals'
import type { CashDividendMode, PositionRecord } from '@tickside/core/domain/position'
import type { FeeSchedule } from '@tickside/core/domain/tw-trading-costs'
import { canHold } from '@/domain/holdings'

/**
 * The metric registry behind alert conditions (docs/plans/alerts-v2.md). Every metric declares
 * which instruments it applies to and computes its value from the live quote plus the samples the
 * background kept from earlier checks. New data levels (daily candles, chips) add fields to
 * {@link MetricContext} and metrics that use them; conditions and storage do not change.
 */

export type Sample = QuoteSample

export interface MetricContext {
  /** The instrument; defaults to the quote's. */
  id?: InstrumentId
  /** `null` when judging post-close data outside the session: quote metrics are then unknown. */
  quote: Quote | null
  /** Earlier samples of the same trading day, oldest first (this check excluded). */
  history: readonly Sample[]
  now: number
  /** Recent daily bars, for metrics with `data: 'daily'`; `null` or absent until fetched. */
  daily?: DailyHistory | null
  /** Average volume by time of day, for metrics with `data: 'intraday'`. */
  intraday?: IntradayProfile | null
  /** Recent institutional net buying and margin balances, for post-close chip metrics. */
  institutional?: Series<'institutional'> | null
  margin?: Series<'margin'> | null
  /** The user's position in the instrument, for holding metrics; `null` when none is held. */
  position?: PositionInput | null
}

/** A holding as the holding metrics judge it (ADR 0020「停損停利提醒」). */
export interface PositionInput {
  trades: readonly PositionRecord[]
  fees: FeeSchedule
  cashDividends: CashDividendMode
  /** The company's payouts (stock dividends add shares); `null` while not fetched. */
  payouts: readonly DividendPayout[] | null
}

/** A context with a quote: what quote, K-line and volume metrics are computed from. */
type QuoteContext = MetricContext & { quote: Quote }

/**
 * History a metric needs beyond the quote, fetched once a day by whoever evaluates it. Chip data
 * comes out after the close and is judged then (`isPostClose`), not every check.
 */
export type MetricData = 'daily' | 'intraday' | 'institutional' | 'margin' | 'dividends'
const POST_CLOSE_DATA: ReadonlySet<MetricData> = new Set(['institutional', 'margin'])

export type MetricValue = number | boolean | null

export interface MetricDef {
  id: string
  /** `number` metrics compare with ≥ / ≤; `flag` metrics hold or not (events hold for one check). */
  type: 'number' | 'flag'
  /** Whether the metric means anything for this instrument (e.g. no price limits on indices). */
  appliesTo: (id: InstrumentId) => boolean
  /** `null` when the data to tell is missing (no trade yet, too little history). */
  evaluate: (context: QuoteContext, params: Readonly<Record<string, number>>) => MetricValue
  /** Chip metrics: computed without a quote. Other metrics are unknown when there is none. */
  evaluateQuoteFree?: (context: MetricContext) => MetricValue
  /** Needs samples from earlier checks: unknown until the background has watched for a while. */
  needsHistory?: boolean
  /**
   * Means the same on a US extended-hours trade (ADR 0016): judged on {@link extendedSessionQuote}
   * when an alert includes those sessions. Day figures (open, high, volume) and K lines belong to
   * the regular session and are not.
   */
  extendedHours?: true
  data?: MetricData
  /** Judged on the user's holding ({@link MetricContext.position}), read only for these. */
  holding?: true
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

/** Taiwan stocks and ETFs: their 5-minute bars and quotes count volume in the same lots. */
const hasIntradayProfile = (id: InstrumentId) =>
  (venueOf(id) === 'tse' || venueOf(id) === 'otc') && !isIndex(id)

/** Taiwan securities with institutional and margin data (not indices). */
const hasChips = (id: InstrumentId) =>
  (venueOf(id) === 'tse' || venueOf(id) === 'otc') && !isIndex(id)

/** A figure of core's (`stock-features/metrics.ts`) on the latest day of its data. */
function chipMetric(id: string, data: 'institutional' | 'margin', figure: MetricRef): MetricDef {
  const evaluate = (context: MetricContext): MetricValue => {
    const series = context[data]
    const day = series?.date.at(-1)
    return day === undefined ? null : valueOn(figure, { [data]: series }, day)
  }
  return {
    id,
    type: 'number',
    appliesTo: hasChips,
    data,
    evaluate,
    evaluateQuoteFree: evaluate,
  }
}

const of = (group: 'foreign' | 'trust') => ({ params: { group } })
/** Chip metrics in lots or days, signed: buying and increases positive (docs/plans/alerts-v2.md D). */
const chipMetrics: MetricDef[] = [
  chipMetric('foreign-net', 'institutional', { metric: 'flow', ...of('foreign') }),
  chipMetric('trust-net', 'institutional', { metric: 'flow', ...of('trust') }),
  chipMetric('foreign-streak', 'institutional', { metric: 'flow-run', ...of('foreign') }),
  chipMetric('trust-streak', 'institutional', { metric: 'flow-run', ...of('trust') }),
  chipMetric('margin-change', 'margin', { metric: 'margin-change', params: { days: 1 } }),
]

type AlertParams = Readonly<Record<string, number>>
/**
 * Judged on the same prices as the tags and the watchlist (`stock-features/history.ts`): adjusted
 * for dividends, with the quote as the bar of its own trading day (a futures night counts toward
 * the next). Unknown on a day the price scale changed, until its reference price is known.
 * Whether the quote's day is today is the caller's concern: the background drops one left from an
 * earlier day (`compute/alerts.ts`).
 */
function dailyMetric(
  id: string,
  type: MetricDef['type'],
  evaluate: (history: StockHistory, day: string, params: AlertParams) => MetricValue,
): MetricDef {
  return {
    id,
    type,
    appliesTo: all,
    data: 'daily',
    evaluate: ({ daily, quote }, params) => {
      if (!daily || quote.time <= 0) return null
      const day = marketDate(venueOf(quote.id), new Date(quote.time))
      const prices = priceSeries(daily, { quote, day }, { listed: hasChips(quote.id) })
      return prices && evaluate({ prices }, day, params)
    },
  }
}
const dailyFlag = (id: string, condition: (params: AlertParams) => Condition) =>
  dailyMetric(id, 'flag', (history, day, params) => holds(condition(params), history, day))
/** `sign` −1: a run of falls as a positive number of days. */
const dailyRun = (id: string, sign: 1 | -1) =>
  dailyMetric(id, 'number', (history, day) => {
    const days = valueOn({ metric: 'close-run' }, history, day)
    return days === null ? null : Math.max(0, sign * days)
  })
const spanOf = (params: AlertParams) => ({ days: params.days ?? 20 })

const dailyMetrics: MetricDef[] = [
  dailyMetric('ma-gap', 'number', (history, day, params) => {
    const close = valueOn({ metric: 'close' }, history, day)
    const average = valueOn({ metric: 'ma', params: spanOf(params) }, history, day)
    return close === null || !average ? null : close / average - 1
  }),
  dailyFlag('n-day-high', (params) => ({ feature: 'new-high', slots: spanOf(params) })),
  dailyFlag('n-day-low', (params) => ({ feature: 'new-low', slots: spanOf(params) })),
  // The bar before alone.
  dailyFlag('prev-high-break', () => ({
    metric: 'close',
    op: '>',
    than: { metric: 'prior-high', params: { days: 2 } },
  })),
  dailyFlag('prev-low-break', () => ({
    metric: 'close',
    op: '<',
    than: { metric: 'prior-low', params: { days: 2 } },
  })),
  dailyRun('up-streak', 1),
  dailyRun('down-streak', -1),
  dailyFlag('kd-golden', () => ({ feature: 'kd-golden' })),
  dailyFlag('kd-dead', () => ({ feature: 'kd-dead' })),
  dailyMetric('rsi', 'number', (history, day, params) =>
    valueOn({ metric: 'rsi', params: { period: params.period ?? 14 } }, history, day),
  ),
  dailyFlag('bb-upper', () => ({ feature: 'band-upper' })),
  dailyFlag('bb-lower', () => ({ feature: 'band-lower' })),
  {
    id: 'volume-ratio',
    type: 'number',
    appliesTo: hasIntradayProfile,
    data: 'intraday',
    // Against the usual volume by now: a quote's time is its last trade (Yahoo), which for a
    // thin stock is long before now and would inflate the ratio. No time is no trade today yet.
    evaluate: ({ intraday, quote, now }) =>
      intraday && quote.volume !== null && quote.time > 0
        ? volumeRatio(intraday, quote.volume, now, marketOf(quote.id).timeZone)
        : null,
  },
]

const metrics: MetricDef[] = [
  {
    id: 'price',
    type: 'number',
    appliesTo: all,
    extendedHours: true,
    evaluate: ({ quote }) => quote.price,
  },
  {
    id: 'change',
    type: 'number',
    appliesTo: all,
    extendedHours: true,
    evaluate: ({ quote }) => changeRatio(quote),
  },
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

/**
 * The unrealized return of the position, net of the estimated selling costs: the figure the
 * holdings screen shows. Unknown without a price or the payouts, when flat, and when the trades do not add up
 * (a sell of more than held, e.g. of stock-dividend shares before the payouts came): a closed
 * position must never look open.
 */
export function holdingReturn(
  id: InstrumentId,
  position: PositionInput | null | undefined,
  quote: Quote,
  now: number,
): number | null {
  // Without the payouts a stock dividend's shares or a cost-lowering dividend would be missing,
  // understating the return: a stop-loss must not fire on that.
  if (!position || position.payouts === null || quote.price === null) return null
  const today = taipeiDate(new Date(now))
  const ledger = replayPosition(position.trades, {
    payouts: position.payouts,
    cashDividends: position.cashDividends,
    today,
  })
  if (ledger.oversold || ledger.shares === 0) return null
  const quoted = { price: quote.price, prevClose: quote.prevClose }
  return valuePosition(id, ledger, position.trades, quoted, today, position.fees).return
}

const holdingMetrics: MetricDef[] = [
  {
    id: 'holding-return',
    type: 'number',
    appliesTo: canHold,
    data: 'dividends',
    holding: true,
    evaluate: ({ position, quote, now }) => holdingReturn(quote.id, position, quote, now),
  },
]

export const METRICS: ReadonlyMap<string, MetricDef> = new Map(
  [...metrics, ...dailyMetrics, ...chipMetrics, ...holdingMetrics].map((m) => [m.id, m]),
)

/** Whether any of these conditions is judged on the user's holding. */
export function needsHolding(conditions: readonly AlertCondition[]): boolean {
  return conditions.some((condition) => METRICS.get(condition.metric)?.holding ?? false)
}

/** Whether these conditions are judged on post-close data, once per data date, not every check. */
export function isPostClose(conditions: readonly AlertCondition[]): boolean {
  return [...dataNeeded(conditions)].some((data) => POST_CLOSE_DATA.has(data))
}

/**
 * Whether these conditions can share one alert. Post-close conditions are judged once a data day
 * without a quote, so a quote or K-line condition beside them would never hold: they only combine
 * with each other (docs/plans/alerts-v2.md C).
 */
export function canCombine(conditions: readonly AlertCondition[]): boolean {
  return conditions.every((condition) => isPostClose([condition]) === isPostClose(conditions))
}

/**
 * The data date post-close conditions are judged on: the latest date of every chip series they
 * use, when those agree; `null` while one is missing or behind the others (judged once it
 * catches up, not on numbers from different days).
 */
export function postCloseDate(
  conditions: readonly AlertCondition[],
  data: Pick<MetricContext, 'institutional' | 'margin'>,
): string | null {
  const dates = new Set<string | null>()
  for (const level of dataNeeded(conditions)) {
    if (level !== 'institutional' && level !== 'margin') continue
    const series = data[level]
    dates.add(series?.date.at(-1) ?? null)
  }
  return dates.size === 1 ? [...dates][0]! : null
}

/** The history levels these conditions need (none for quote-only conditions). */
export function dataNeeded(conditions: readonly AlertCondition[]): Set<MetricData> {
  const needed = new Set<MetricData>()
  for (const condition of conditions) {
    const data = METRICS.get(condition.metric)?.data
    if (data) needed.add(data)
  }
  return needed
}

export function metricValue(condition: AlertCondition, context: MetricContext): MetricValue {
  const metric = METRICS.get(condition.metric)
  const id = context.id ?? context.quote?.id
  if (!metric || !id || !metric.appliesTo(id)) return null
  const params = condition.params ?? {}
  if (context.quote) return metric.evaluate({ ...context, quote: context.quote }, params)
  return metric.evaluateQuoteFree?.(context) ?? null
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

/** US stocks have extended-hours trades; indices do not (ADR 0016). */
export const hasExtendedHours = (id: InstrumentId) => venueOf(id) === 'us' && !isIndex(id)

/** Whether every condition can be judged on an extended-hours trade (price and change only). */
export function conditionsExtendable(conditions: readonly AlertCondition[]): boolean {
  return conditions.every((condition) => METRICS.get(condition.metric)?.extendedHours ?? false)
}

/**
 * The quote an extended-hours check judges: the last pre-market, post-market or overnight trade
 * as the price, against the regular close it follows as the reference, the way the extended line
 * reads on screen (DESIGN.md 美股延長時段). Day figures are the regular session's, so they are
 * left out. `null` without a paired trade (`Quote.extended`), or with one from an earlier trading
 * day than `now`: from 21:00 New York the overnight session is the next day's, and until its
 * first trade the last one is still the evening's (a weekend's is Friday's), already judged.
 */
export function extendedSessionQuote(quote: Quote, now: number): Quote | null {
  const { extended } = quote
  if (!extended || quote.price === null) return null
  const venue = venueOf(quote.id)
  if (marketDate(venue, new Date(extended.time)) !== marketDate(venue, new Date(now))) return null
  return {
    id: quote.id,
    name: quote.name,
    price: extended.price,
    prevClose: quote.price,
    open: null,
    high: null,
    low: null,
    volume: null,
    limitUp: null,
    limitDown: null,
    bids: [],
    asks: [],
    time: extended.time,
  }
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
