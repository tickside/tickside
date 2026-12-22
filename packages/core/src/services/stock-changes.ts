import {
  CHANGE_CHIP_DAYS,
  CHANGE_HISTORY_CALENDAR_DAYS,
  changeReference,
  institutionalChanges,
  isRescaled,
  marginChanges,
  type ChangeReference,
  type ChipChanges,
} from '../compute/stock-changes'
import {
  dailyMoves,
  sectorShares,
  type CompanionMoves,
  type SectorShares,
} from '../compute/relative-move'
import { SourceError } from '../data/http/errors'
import {
  fetchYahooInstitutionalHistory,
  fetchYahooMarginHistory,
} from '../data/sources/yahoo/chips'
import { fetchYahooSectorConstituents } from '../data/sources/yahoo/sectors'
import { fetchYahooQuoteExtras } from '../data/sources/yahoo/stock-list'
import { isIndex, parseInstrumentId, venueOf, type InstrumentId } from '../domain/instrument'
import { marketDate, marketOf, zonedClock, type HolidayCalendar } from '../domain/market'
import {
  LISTING_VENUES,
  type ListingVenue,
  type MarketDayStore,
  type PriceAdjustment,
} from '../domain/market-day'
import { sectorNamed, type Sector } from '../domain/sectors'
import { fetchCandles } from './candles'
import { fillAdjustments, latestMarketDay } from './market-days'
import { fetchQuoteGroup } from './quotes'

const DAY_MS = 86_400_000
const shift = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)

/** The exchange whose reports hold the security's price adjustments; `null` for all others. */
export function listingVenueOf(id: InstrumentId): ListingVenue | null {
  const venue = venueOf(id)
  return isIndex(id) ? null : (LISTING_VENUES.find((v) => v === venue) ?? null)
}

const adjustmentSpan = (now: Date, holidays?: HolidayCalendar) => {
  const to = latestMarketDay(now, holidays)
  return { from: shift(to, -CHANGE_HISTORY_CALENDAR_DAYS), to }
}

/**
 * Makes `store` hold the price adjustments {@link fetchChangeReferences} needs, the latest day's
 * asked for again if they were already: when TPEx has them out was never measured, so they are
 * asked for once with the closes and once in the evening.
 */
export async function refreshAdjustments(
  venue: ListingVenue,
  {
    store,
    holidays,
    now = new Date(),
    signal,
  }: { store: MarketDayStore; holidays?: HolidayCalendar; now?: Date; signal?: AbortSignal },
): Promise<void> {
  await fillAdjustments(venue, adjustmentSpan(now, holidays), store, { signal, recheck: true })
}

interface HistorySource {
  store: MarketDayStore
  holidays?: HolidayCalendar
  now?: Date
  signal?: AbortSignal
}

async function adjustmentsByCode(
  venue: ListingVenue,
  { store, holidays, now = new Date(), signal }: HistorySource,
): Promise<Map<string, PriceAdjustment[]>> {
  const events = new Map<string, PriceAdjustment[]>()
  const span = adjustmentSpan(now, holidays)
  for (const event of await fillAdjustments(venue, span, store, { signal })) {
    events.set(event.code, [...(events.get(event.code) ?? []), event])
  }
  return events
}

/**
 * Daily history reduced for `compute/stock-changes.ts`, for securities of one exchange
 * (`venue`) or, with `null`, for anything without its price adjustments: indices, futures and US
 * stocks. An instrument Yahoo has no bars for is left out.
 *
 * The adjustments come from the exchange's reports and are kept in `store` (ADR 0025): the first
 * time takes a dozen requests, up to a minute or two; afterwards four small ones a trading day.
 */
export async function fetchChangeReferences(
  ids: readonly InstrumentId[],
  {
    venue,
    store,
    holidays,
    now = new Date(),
    signal,
  }: {
    venue: ListingVenue | null
    store: MarketDayStore
    holidays?: HolidayCalendar
    now?: Date
    signal?: AbortSignal
  },
): Promise<Partial<Record<InstrumentId, ChangeReference>>> {
  const events = venue
    ? await adjustmentsByCode(venue, { store, holidays, now, signal })
    : new Map<string, PriceAdjustment[]>()
  const candles = await fetchCandles(ids, 'd', { signal, futuresHolidays: holidays })
  const references: Partial<Record<InstrumentId, ChangeReference>> = {}
  for (const id of ids) {
    const own = venue ? (events.get(parseInstrumentId(id).code) ?? []) : []
    const reference = changeReference(candles[id] ?? [], own, marketOf(id).timeZone)
    if (reference) references[id] = reference
  }
  return references
}

const INDEX_OF: Record<ListingVenue, InstrumentId> = { tse: 'tse:t00', otc: 'otc:o00' }

async function fetchShares(
  ids: readonly InstrumentId[],
  venue: ListingVenue,
  sector: string | null,
  source: HistorySource,
): Promise<SectorShares> {
  const indexId = INDEX_OF[venue]
  const [events, candles] = await Promise.all([
    adjustmentsByCode(venue, source),
    fetchCandles([indexId, ...ids], 'd', { signal: source.signal }),
  ])
  const { timeZone } = marketOf(indexId)
  const index = dailyMoves(indexId, candles[indexId] ?? [], [], timeZone)
  // Every stock would be left out, which must not pass for stocks too new to compare.
  if (index.returns.size === 0) {
    throw new SourceError('upstream', 'yahoo', `no daily bars for ${indexId}`)
  }
  const marketDays = (candles[indexId] ?? []).map(
    (bar) => zonedClock(new Date(bar.time * 1000), timeZone).date,
  )
  const members = ids.map((id) =>
    dailyMoves(
      id,
      candles[id] ?? [],
      events.get(parseInstrumentId(id).code) ?? [],
      timeZone,
      marketDays,
    ),
  )
  return sectorShares(members, index, sector)
}

/** The sector each stock is in, by its id; `null` for ETFs and what Yahoo lists in none. */
export async function fetchSectorIds(
  ids: readonly InstrumentId[],
  venue: ListingVenue,
  signal?: AbortSignal,
): Promise<Partial<Record<InstrumentId, string | null>>> {
  const extras = await fetchYahooQuoteExtras(ids, signal)
  return Object.fromEntries(
    ids.map((id) => [id, sectorNamed(venue, extras[id]?.sector ?? '')?.id ?? null]),
  )
}

/**
 * What every stock of a sector usually shares with its market and with the rest of the sector:
 * up to 4 requests for the list of its stocks and 6 for their daily bars, reduced to some 10 KB.
 */
export async function fetchSectorShares(
  sector: Sector,
  source: HistorySource,
): Promise<SectorShares> {
  const members = await fetchYahooSectorConstituents(sector, source.signal)
  return fetchShares(
    members.map((quote) => quote.id),
    sector.market,
    sector.name,
    source,
  )
}

/** The same against the market alone, for securities without a sector. */
export async function fetchMarketShares(
  ids: readonly InstrumentId[],
  venue: ListingVenue,
  source: HistorySource,
): Promise<SectorShares> {
  return fetchShares(ids, venue, null, source)
}

/**
 * Today's moves of indices and Taiwan stocks, one request per 50. Left out: those not traded yet,
 * and those whose previous close is on another price scale today.
 */
export async function fetchCompanionMoves(
  ids: readonly InstrumentId[],
  signal?: AbortSignal,
): Promise<CompanionMoves> {
  const { quotes } = await fetchQuoteGroup('tw', [...ids], signal)
  const moves: CompanionMoves = {}
  for (const quote of Object.values(quotes)) {
    if (quote.price === null || quote.time <= 0) continue
    if (!isIndex(quote.id) && isRescaled(quote)) continue
    moves[quote.id] = {
      date: marketDate(venueOf(quote.id), new Date(quote.time)),
      ratio: quote.price / quote.prevClose - 1,
    }
  }
  return moves
}

export const CHIP_CHANGE_DATASETS = ['institutional', 'margin'] as const
export type ChipChangeDataset = (typeof CHIP_CHANGE_DATASETS)[number]

/** The latest published day's changes in one dataset, one request; `null` when it has no days. */
export async function fetchChipChanges(
  dataset: ChipChangeDataset,
  id: InstrumentId,
  signal?: AbortSignal,
): Promise<ChipChanges | null> {
  return dataset === 'institutional'
    ? institutionalChanges(await fetchYahooInstitutionalHistory(id, CHANGE_CHIP_DAYS, signal))
    : marginChanges(await fetchYahooMarginHistory(id, CHANGE_CHIP_DAYS, signal))
}
