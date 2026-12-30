import { isIndex, venueOf, type InstrumentId } from './instrument'

/** The two exchanges whose whole-market closes come as one report a day; also their id venues. */
export const LISTING_VENUES = ['tse', 'otc'] as const
export type ListingVenue = (typeof LISTING_VENUES)[number]

/** The exchange a stock or ETF is listed on; `null` for an index, a future and US stocks. */
export function listingVenueOf(id: InstrumentId): ListingVenue | null {
  const venue = venueOf(id)
  return isIndex(id) ? null : (LISTING_VENUES.find((v) => v === venue) ?? null)
}

/** A Taiwan stock or ETF: what the two exchanges publish reports of. */
export const isTaiwanSecurity = (id: InstrumentId) => listingVenueOf(id) !== null

/**
 * Every security of one exchange on one trading day, as columns in the order of `codes`: a year
 * of days is kept and scanned whole (ADR 0025), so no object per security. Prices are as traded,
 * never adjusted ({@link PriceAdjustment}); all four are `NaN` for a security that did not trade.
 */
export interface MarketDay {
  venue: ListingVenue
  /** `YYYY-MM-DD`. */
  date: string
  codes: string[]
  open: Float64Array
  high: Float64Array
  low: Float64Array
  close: Float64Array
  /** Shares. */
  volume: Float64Array
  /** NT$. */
  turnover: Float64Array
}

/** One security's close on a day, and its change as the exchange's own table states it. */
export interface DayChange {
  close: number
  /**
   * Against the previous close; `null` when the exchange does not compare the two: an ex-dividend
   * or ex-rights day, or no trade the session before (data-sources §19).
   */
  change: number | null
  /** Shares. */
  volume: number
}

/** The securities of one exchange that traded on a day, by code. */
export type DayChanges = ReadonlyMap<string, DayChange>

/**
 * A day a security's price scale changed: ex-dividend or ex-rights, trading resumed after a
 * capital reduction, a par value change or an ETF split. Prices before `date` compare with those
 * from it on once multiplied by `reference / before`.
 */
export interface PriceAdjustment {
  code: string
  date: string
  /** The last close before `date`. */
  before: number
  /** The exchange's reference price for `date`. */
  reference: number
  /**
   * The one with only the dividends taken off (減除股利參考價), where it is another: with new
   * shares sold to the holders. The day's limits are set from both, up from the higher.
   */
  dividendsOnly?: number
}

/**
 * Listed company shares: four digits from 1 to 9. Leaves out ETFs (`00…`), preferred shares
 * (`2881A`), TDRs (`91…`, four or six digits), ETNs and REITs, the universe the market's breadth
 * is counted over (ADR 0025「口徑」).
 */
export const isCommonStockCode = (code: string) =>
  /^[1-9]\d{3}$/.test(code) && !code.startsWith('91')

/** Adjustments known for every date from `from` through `to`. */
export interface AdjustmentRecord {
  from: string
  to: string
  events: PriceAdjustment[]
}

/**
 * A day's closes are out hours before its volume and turnover are final (`marketDaysFinal` in
 * publication.ts): an `early` day is good for prices, and is fetched once more later.
 */
export type SavedState = 'early' | 'final'

/** A date's closes are kept, or it is known to have none. */
export type DateState = SavedState | 'closed'

/**
 * Where the days are kept; each app brings its own (ADR 0025), core keeps none. A day saved as
 * `final` is never fetched again.
 */
export interface MarketDayStore {
  /** Every date settled: its closes saved, or known to have none (`closed`). */
  dates(venue: ListingVenue): Promise<ReadonlyMap<string, DateState>>
  /** The saved days from `from` through `to`, oldest first. */
  days(venue: ListingVenue, from: string, to: string): Promise<MarketDay[]>
  /** Replaces what was saved for the day. */
  saveDay(day: MarketDay, state: SavedState): Promise<void>
  /** A past date the exchange has nothing for, though the calendar has no holiday there. */
  saveClosed(venue: ListingVenue, date: string): Promise<void>
  adjustments(venue: ListingVenue): Promise<AdjustmentRecord | null>
  saveAdjustments(venue: ListingVenue, record: AdjustmentRecord): Promise<void>
}
