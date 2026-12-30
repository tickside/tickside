import type { InstrumentId } from '../../domain/instrument'
import {
  isBehind,
  STOCK_DATASETS,
  type StockDataset,
  type StockRows,
} from '../../domain/stock-rows'
import { holds, type Condition } from '../stock-features/condition'
import type { Series, StockHistory } from '../stock-features/history'
import { codeOf, type Judged } from './judge'
import { isByStock } from './needs'
import type { Screening } from './result'

/**
 * The conditions on what there is only a stock at a time (`needs.ts`), judged after all others and
 * of the stocks that meet those: nobody asks some two thousand times to list ten.
 */

/** What is known of each stock so far. */
export type KnownRows = Readonly<Record<StockDataset, ReadonlyMap<InstrumentId, StockRows>>>

/** `rows` as conditions read them; all trading is told by the closes. */
const SERIES_OF: Readonly<
  Record<StockDataset, (rows: StockRows, prices: StockHistory['prices']) => StockHistory>
> = {
  brokers: ({ date, value }, prices) => {
    const volumes = new Map(prices?.date.map((day, i) => [day, prices.volume[i] ?? null]))
    const brokers: Series<'brokers'> = {
      date,
      net: value,
      volume: date.map((day) => volumes.get(day) ?? null),
    }
    return { brokers }
  },
  holders: ({ date, value }) => ({ holders: { date, major: value } }),
}

/** `history` with what is `known` of the stock; nothing is said of what is not. */
function withRows(history: StockHistory, id: InstrumentId, known: KnownRows): StockHistory {
  const own = STOCK_DATASETS.flatMap((dataset) => {
    const rows = known[dataset].get(id)
    return rows && rows.date.length > 0 ? [SERIES_OF[dataset](rows, history.prices)] : []
  })
  return own.length > 0 ? Object.assign({}, history, ...own) : history
}

/**
 * `judged`, which was asked all of `conditions` but those by stock, with these too. One not known
 * yet is neither in nor out, so that what is listed only grows as more comes in. `allBut` is of
 * those known: what leaving out a condition of the others would add has not been asked for.
 */
export function narrowed(
  judged: Judged,
  conditions: readonly Condition[],
  known: KnownRows,
): Judged {
  const { met, allBut, alone, day } = judged
  const byStock = conditions.filter(isByStock)
  const others = conditions.filter((one) => !isByStock(one))
  const stocks = new Map(judged.stocks)
  const verdictsOf = (id: InstrumentId) => {
    const code = codeOf(id)
    const history = withRows(judged.stocks.get(code) ?? {}, id, known)
    stocks.set(code, history)
    return byStock.map((one) => holds(one, history, day))
  }
  const verdicts = new Map([...met].map((id) => [id, verdictsOf(id)]))
  const those = (which: (own: readonly (boolean | null)[]) => boolean) =>
    new Set([...verdicts].flatMap(([id, own]) => (which(own) ? [id] : [])))

  return {
    ...judged,
    stocks,
    met: those((own) => own.every((one) => one === true)),
    allBut: conditions.map((condition) => {
      const at = byStock.indexOf(condition)
      if (at >= 0) return those((own) => own.every((one, i) => one === (i !== at)))
      const more = allBut[others.indexOf(condition)] ?? []
      return new Set([...more].filter((id) => verdictsOf(id).every((one) => one === true)))
    }),
    alone: conditions.map((condition) => {
      const at = byStock.indexOf(condition)
      if (at >= 0) return those((own) => own[at] === true).size
      return alone[others.indexOf(condition)] ?? 0
    }),
    unknown: new Set([
      ...judged.unknown,
      ...those((own) => own.includes(null) && !own.includes(false)),
    ]),
  }
}

/**
 * `own`, found of what `narrowed` judged, beside `before`, found by the other `conditions` alone.
 * Only of the stocks in `before` is anything known, so nothing is counted of other stages and
 * industries, which would pass for few; and what leaving out one of the others would add is only
 * told while they leave nothing to ask about, as so many more to ask about. Nor are those listed
 * that come nearest to a drawing: they would be the nearest of the few ever asked about.
 */
export function afterNarrowing(
  before: Screening,
  own: Screening,
  conditions: readonly Condition[],
): Screening {
  const candidates = before.closest ? 0 : before.rows.length
  const others = conditions.filter((one) => !isByStock(one))
  return {
    ...own,
    ...(own.closest && { rows: [], closest: false }),
    candidates,
    stages: before.stages,
    industries: [],
    without: conditions.map((one, i) => {
      if (isByStock(one)) return own.without[i] ?? 0
      return candidates === 0 ? (before.without[others.indexOf(one)] ?? 0) : 0
    }),
  }
}

/** The source skips a day of some stock now and then (11 of 240 in 20 days, data-sources §12). */
const NEVER_IN = 0.02

/**
 * How many of `judged` meet `condition`, which is by stock; `undefined` unless every stock that
 * traded has been asked about, and has the day, as of some it would pass for all there are.
 */
export function countByStock(
  { stocks, traded, day }: Pick<Judged, 'stocks' | 'traded' | 'day'>,
  condition: Condition,
  known: KnownRows,
  datasets: readonly StockDataset[],
): number | undefined {
  let [count, behind] = [0, 0]
  for (const id of traded.keys()) {
    const own = datasets.map((one) => ({ dataset: one, rows: known[one].get(id) }))
    if (own.some(({ rows }) => !rows)) return undefined
    // One the source has nothing of at all is not late.
    if (own.some(({ dataset, rows }) => rows!.date.length > 0 && isBehind(dataset, rows!, day))) {
      behind++
    }
    const history = withRows(stocks.get(codeOf(id)) ?? {}, id, known)
    if (holds(condition, history, day)) count++
  }
  return behind > traded.size * NEVER_IN ? undefined : count
}
