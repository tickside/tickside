import { FEATURES, slotsOf } from './features'
import { CADENCE, DATASETS, type DatasetId, type StockHistory } from './history'
import { METRICS, type Params } from './metrics'

/**
 * A question about one security on one day (ADR 0027), as plain data: it can be stored, listed
 * and put together from others. Periods count in the steps of the data asked about: trading days
 * it has, or weeks and months.
 */
export type Condition =
  | { metric: string; params?: Params; op: Comparison; than: number | MetricRef }
  /** A named one, with its slots filled in or left at their defaults. */
  | { feature: string; slots?: Params }
  | { all: readonly Condition[] }
  | { any: readonly Condition[] }
  | { not: Condition }
  /** So many days earlier. */
  | { before: number; of: Condition }
  /** On at least one of the last days, this one included. */
  | { within: number; of: Condition }
  /** On every one of the last days, this one included. */
  | { lasting: number; of: Condition }

export type Comparison = '>' | '<' | '>=' | '<='
export interface MetricRef {
  metric: string
  params?: Params
  /** So many times that figure: 1.05 for 「高於均線 5%」. */
  times?: number
}

/** `null`: not known, for lack of data or an id from a newer version. Never the same as "no". */
export type Verdict = boolean | null

const EPSILON = 1e-9
/** Prices are money with a few decimals; adjusting them leaves float dust. */
const compare = (a: number, b: number) => {
  const close = EPSILON * Math.max(Math.abs(a), Math.abs(b))
  // Infinite: so many times nothing.
  if (a === b || (Number.isFinite(close) && Math.abs(a - b) <= close)) return 0
  return a > b ? 1 : -1
}

const every = (verdicts: Iterable<Verdict>): Verdict => {
  let result: Verdict = true
  for (const verdict of verdicts) {
    if (verdict === false) return false
    if (verdict === null) result = null
  }
  return result
}
const some = (verdicts: Iterable<Verdict>): Verdict => {
  let result: Verdict = false
  for (const verdict of verdicts) {
    if (verdict === true) return true
    if (verdict === null) result = null
  }
  return result
}

/** Where one day is in each dataset; −1 where it has none. */
type Place = Readonly<Partial<Record<DatasetId, number>>>

function placeOf(history: StockHistory, day: string): Place {
  const place: Partial<Record<DatasetId, number>> = {}
  for (const id of DATASETS) {
    const dates = history[id]?.date
    if (!dates) continue
    let [low, high] = [0, dates.length]
    while (low < high) {
      const middle = (low + high) >> 1
      if (dates[middle]! <= day) low = middle + 1
      else high = middle
    }
    place[id] = CADENCE[id] === 'slow' || dates[low - 1] === day ? low - 1 : -1
  }
  return place
}

function measure(
  { metric, params = {}, times = 1 }: MetricRef,
  history: StockHistory,
  place: Place,
  back: number,
): number | null {
  const definition = METRICS.get(metric)
  const at = definition && place[definition.data]
  if (at === undefined || at < 0 || at - back < 0) return null
  const value = definition!.at(history, at - back, params)
  return value === null ? null : value * times
}

function judge(condition: Condition, history: StockHistory, place: Place, back: number): Verdict {
  const on = (of: Condition, earlier = 0) => judge(of, history, place, back + earlier)
  const days = function* (n: number, of: Condition) {
    for (let k = 0; k < n; k++) yield on(of, k)
  }
  const each = function* (list: readonly Condition[]) {
    for (const one of list) yield on(one)
  }
  if ('metric' in condition) {
    const { than, op } = condition
    const value = measure(condition, history, place, back)
    if (value === null) return null
    const other = typeof than === 'number' ? than : measure(than, history, place, back)
    if (other === null) return null
    const order = compare(value, other)
    return op === '>' ? order > 0 : op === '<' ? order < 0 : op === '>=' ? order >= 0 : order <= 0
  }
  if ('feature' in condition) {
    const feature = FEATURES.get(condition.feature)
    return feature ? on(feature.when(slotsOf(feature, condition.slots))) : null
  }
  if ('all' in condition) return every(each(condition.all))
  if ('any' in condition) return some(each(condition.any))
  if ('not' in condition) {
    const verdict = on(condition.not)
    return verdict === null ? null : !verdict
  }
  if ('before' in condition) return on(condition.of, condition.before)
  if ('within' in condition) return some(days(condition.within, condition.of))
  if ('lasting' in condition) return every(days(condition.lasting, condition.of))
  return null
}

/** Whether `condition` held on `day` (`YYYY-MM-DD`), judged only on what was known by then. */
export const holds = (condition: Condition, history: StockHistory, day: string): Verdict =>
  judge(condition, history, placeOf(history, day), 0)

/** A metric's figure on `day`, or so many days `before` it. */
export const valueOn = (
  metric: MetricRef,
  history: StockHistory,
  day: string,
  before = 0,
): number | null => measure(metric, history, placeOf(history, day), before)

/** The datasets a condition reads: what has to be fetched for it, and nothing else. */
export function datasetsOf(condition: Condition): Set<DatasetId> {
  const found = new Set<DatasetId>()
  const visit = (one: Condition): void => {
    if ('metric' in one) {
      for (const ref of [one, one.than]) {
        const data = typeof ref === 'number' ? undefined : METRICS.get(ref.metric)?.data
        if (data) found.add(data)
      }
    } else if ('feature' in one) {
      const feature = FEATURES.get(one.feature)
      if (feature) visit(feature.when(slotsOf(feature, one.slots)))
    } else if ('all' in one) one.all.forEach(visit)
    else if ('any' in one) one.any.forEach(visit)
    else visit('not' in one ? one.not : one.of)
  }
  visit(condition)
  return found
}

/**
 * How many trading days of `data` it takes before `condition` can be judged. Fewer leave it
 * unknown, except where one part settles it alone. A run may turn out longer than what is there.
 */
export function daysNeeded(condition: Condition, data: DatasetId = 'prices'): number {
  const of = (one: Condition) => daysNeeded(one, data)
  const most = (list: readonly Condition[]) => Math.max(0, ...list.map(of))
  if ('metric' in condition) {
    const { than } = condition
    const reachOf = ({ metric, params = {} }: MetricRef, against?: number) => {
      const definition = METRICS.get(metric)
      return definition?.data === data ? definition.reach(params, against) : 0
    }
    return typeof than === 'number'
      ? reachOf(condition, than)
      : Math.max(reachOf(condition), reachOf(than))
  }
  if ('feature' in condition) {
    const feature = FEATURES.get(condition.feature)
    return feature ? of(feature.when(slotsOf(feature, condition.slots))) : 0
  }
  if ('all' in condition) return most(condition.all)
  if ('any' in condition) return most(condition.any)
  if ('not' in condition) return of(condition.not)
  const earlier =
    'before' in condition
      ? condition.before
      : ('within' in condition ? condition.within : condition.lasting) - 1
  const own = of(condition.of)
  return own === 0 ? 0 : own + earlier
}

/**
 * The latest day everything `condition` reads is there for: chips come out hours after the close,
 * so what is known of today differs. `null` when a dataset is missing.
 */
export function latestDayOf(condition: Condition, history: StockHistory): string | null {
  const lasts = [...datasetsOf(condition)].map((id) => ({
    slow: CADENCE[id] === 'slow',
    date: history[id]?.date.at(-1),
  }))
  if (lasts.length === 0 || lasts.some(({ date }) => date === undefined)) return null
  const daily = lasts.filter(({ slow }) => !slow)
  // A week's or a month's figure holds from its date on, so it never sets the day back.
  return (daily.length > 0 ? daily : lasts).map(({ date }) => date!).toSorted()[0]!
}
