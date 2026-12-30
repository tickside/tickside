import { instrumentId, type InstrumentId } from '../../domain/instrument'
import type { ListingVenue, MarketDay, PriceAdjustment } from '../../domain/market-day'
import type { StockReader } from '../stock-features/companies'
import { holds, type Condition } from '../stock-features/condition'
import type { StockHistory } from '../stock-features/history'
import { screenAll, tradedRows, type TradedRow } from '../stock-features/screen'

/** Which stocks of one exchange meet what is asked of them. */

export type Stocks = ReadonlyMap<string, StockHistory>

export const codeOf = (id: InstrumentId) => id.slice(id.indexOf(':') + 1)
export const byId = <T>(venue: ListingVenue, entries: Iterable<readonly [string, T]>) =>
  [...entries].map(([code, value]) => [instrumentId(venue, code), value] as const)

/** `stocks` with what `readers` tell of each on `day`; the very same map when there are none. */
export function informed(
  venue: ListingVenue,
  stocks: Stocks,
  day: string,
  readers: readonly StockReader[],
): Stocks {
  if (readers.length === 0) return stocks
  return new Map(
    [...stocks].map(([code, history]) => {
      const at = history.prices?.date.lastIndexOf(day) ?? -1
      const close = at < 0 ? null : (history.prices!.traded?.[at] ?? null)
      const id = instrumentId(venue, code)
      return [code, Object.assign({}, history, ...readers.map((read) => read(id, day, close)))]
    }),
  )
}

/** Of any stock: there is no such metric. */
const NOT_KNOWN: Condition = { metric: '', op: '>', than: 0 }
/** Whether there are the days a condition takes: without, whatever those there are say, no stock can be told. */
export type IsTold = (condition: Condition) => boolean
const asTold = (conditions: readonly Condition[], isTold: IsTold) =>
  conditions.map((one) => (isTold(one) ? one : NOT_KNOWN))

/** One exchange judged on one day. */
export interface Judged {
  day: string
  stocks: Stocks
  /** Trading days there are, up to the day judged. */
  days: number
  /** All that traded that day. */
  traded: ReadonlyMap<InstrumentId, TradedRow>
  /** Those that meet every condition; without conditions all that traded. */
  met: ReadonlySet<InstrumentId>
  /** By condition, those that meet all but that one. */
  allBut: readonly ReadonlySet<InstrumentId>[]
  /** By condition, how many meet it by itself. */
  alone: readonly number[]
  /** Too little to tell of these. */
  unknown: ReadonlySet<InstrumentId>
}

/** Both `conditions` here and `bonusesOf` read `stocks`: `informed` of all that either takes. */
export function judge(
  venue: ListingVenue,
  {
    days,
    stocks,
    adjustments,
  }: {
    /** Oldest first. */
    days: readonly MarketDay[]
    stocks: Stocks
    adjustments: readonly PriceAdjustment[]
  },
  { day, conditions, isTold }: { day: string; conditions: readonly Condition[]; isTold: IsTold },
): Judged {
  const at = days.findLastIndex((one) => one.date <= day)
  const own = days[at]
  const rows = own?.date === day ? tradedRows(own, stocks, stocks.keys(), adjustments) : []
  const traded = new Map(
    byId(
      venue,
      rows.map((row) => [row.code, row]),
    ),
  )
  const found = screenAll(stocks, day, asTold(conditions, isTold))
  const idsOf = (codes: readonly string[]) =>
    new Set(codes.map((code) => instrumentId(venue, code)))
  return {
    day,
    stocks,
    days: at + 1,
    traded,
    met: conditions.length === 0 ? new Set(traded.keys()) : idsOf(found.codes),
    allBut: found.allBut.map(idsOf),
    alone: found.alone,
    unknown: idsOf(found.unknown),
  }
}

/**
 * Of those that meet the conditions, which of `bonuses` (加分) each meets too, in the order given;
 * `null`: too little to tell. They keep none out.
 */
export function bonusesOf(
  { met, stocks, day }: Judged,
  bonuses: readonly Condition[],
  isTold: IsTold,
): ReadonlyMap<InstrumentId, readonly (boolean | null)[]> {
  const wanted = asTold(bonuses, isTold)
  return new Map(
    [...met].map((id) => {
      const history = stocks.get(codeOf(id))
      return [id, wanted.map((one) => (history ? holds(one, history, day) : null))]
    }),
  )
}

/**
 * How many of `stocks` meet `condition` by itself. `undefined` where not one could be told, for
 * want of its days or as of tables that are of another quarter: that is not none.
 */
export function countAlone(
  stocks: Stocks,
  { day, condition, isTold }: { day: string; condition: Condition; isTold: IsTold },
): number | undefined {
  if (!isTold(condition)) return undefined
  const { alone, unknown } = screenAll(stocks, day, [condition])
  return unknown.length === stocks.size ? undefined : alone[0]
}
