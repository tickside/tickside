import { useQueries, useQuery, useQueryClient, type QueryClient } from '@tanstack/vue-query'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import {
  relativeReferenceOf,
  type RelativeReference,
  type SectorShares,
} from '@tickside/core/compute/relative-move'
import {
  institutionalSeries,
  marginSeries,
  type DailyHistory,
  type Series,
} from '@tickside/core/compute/stock-features/history'
import { parseInstrumentId, venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import type { HolidayCalendar } from '@tickside/core/domain/market'
import type { ListingVenue, PriceAdjustment } from '@tickside/core/domain/market-day'
import { SECTORS } from '@tickside/core/domain/sectors'
import { latestDue } from '@tickside/core/domain/publication'
import { latestMarketDay } from '@tickside/core/services/market-days'
import {
  fetchCompanionMoves,
  fetchDailyHistories,
  fetchMarketShares,
  fetchSectorIds,
  fetchSectorShares,
  listingVenueOf,
  refreshAdjustments,
} from '@tickside/core/services/stock-changes'
import { takeTurn } from '@/platform/exclusive'
import { dailyHistoryDb } from '@/platform/daily-history-db'
import { marketDaysDb } from '@/platform/market-days-db'

import { useMarketCalendars } from './calendars'
import { institutionalDays, marginDays } from './chip-days'
import { hasStockChips } from './chips-scope'
import { usePollWhileOpen } from './poll'
import { askPostClose } from './post-close'

export { listingVenueOf }

const CHIP_DATASETS = ['institutional', 'margin'] as const
type ChipDataset = (typeof CHIP_DATASETS)[number]
type ChipSeries = Series<'institutional'> | Series<'margin'>

/** Without an exchange report to key them by, references are fetched again at this pace. */
const REFERENCE_STALE_MS = 30 * 60_000
/** A failed request, or a day that is due but not out: ask again, ever less often. */
const RETRY_MS = 5 * 60_000
const RETRY_MAX_MS = 2 * 60 * 60_000
/** After `tries`: a delisted stock never answers, a day the market closed for never comes. */
const retryAfter = (tries: number) => Math.min(RETRY_MS * 2 ** Math.max(0, tries - 1), RETRY_MAX_MS)
/**
 * Kept as long as `persistence.ts` keeps them: opening a security, or another group, drops these
 * queries' observers, and collected ones would be fetched again (and leave the stored cache).
 */
const PRICES_KEPT_MS = 12 * 60 * 60_000
/** Which sector a stock is in hardly ever changes. */
const SECTOR_IDS_STALE_MS = 24 * 60 * 60_000
/** A sector's shares take some ten requests and serve every group: until the next evening. */
const SHARES_KEPT_MS = 24 * 60 * 60_000
/** The market and up to 20 peers per stock: a median moves slowly, and quotes come first. */
const COMPANION_POLL_MS = 60_000
const CHIPS_KEPT_MS = 24 * 60 * 60_000
/** One after another with a gap, so that a group's never fill the queue (`yahooLimiter`). */
export const CHIP_GAP_MS = 700

/** Runs each task after every one before it has ended, and `gapMs` more. */
function createQueue(gapMs: number) {
  let last: Promise<unknown> = Promise.resolve()
  return <T>(task: () => Promise<T>, signal: AbortSignal): Promise<T> => {
    const turn = last.then(async () => {
      signal.throwIfAborted()
      try {
        return await task()
      } finally {
        await new Promise((resolve) => setTimeout(resolve, gapMs))
      }
    })
    last = turn.catch(() => {})
    return turn
  }
}
const paced = createQueue(CHIP_GAP_MS)
const oneSector = createQueue(0)

/** Moves when a day's closes are due, and again in the evening, by when they are final. */
const settledOn = (now: Date, holidays: HolidayCalendar | undefined) =>
  [latestMarketDay(now, holidays), latestDue('marketDaysFinal', now, holidays)].join('|')

/**
 * One round of an exchange's price adjustments, after which `marketDaysDb` has them, serves every
 * group and page. The popup and the side panel would ask for the same ones: one at a time.
 */
const askAdjustments = (
  client: QueryClient,
  venue: ListingVenue,
  settled: string,
  holidays: HolidayCalendar | undefined,
) =>
  client.fetchQuery({
    queryKey: ['price-adjustments', venue, settled],
    queryFn: ({ signal }) =>
      takeTurn(`price-adjustments:${venue}`, { signal, onHandover: () => {} }, async () => {
        await refreshAdjustments(venue, { store: marketDaysDb, holidays, signal })
        return true
      }),
    staleTime: Infinity,
    gcTime: PRICES_KEPT_MS,
  })

export type Rescales = DailyHistory['rescales']
const NO_RESCALES: Rescales = []
const factorsOf = (events: readonly PriceAdjustment[], code: string): Rescales =>
  events
    .filter((event) => event.code === code)
    .map(({ date, before, reference }) => ({ date, factor: reference / before }))
    .toSorted((a, b) => a.date.localeCompare(b.date))

/**
 * The changes of one security's price scale (ex-dividends, reductions) over some 14 months. What
 * is known already comes at once; the exchange's reports, a minute or two the first time, follow.
 * Nothing but a Taiwan stock has any.
 */
export function useRescales(
  id: MaybeRefOrGetter<InstrumentId>,
  enabled: MaybeRefOrGetter<boolean> = true,
) {
  const client = useQueryClient()
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
  const calendars = useMarketCalendars()
  const venue = computed(() => (toValue(enabled) ? listingVenueOf(toValue(id)) : null))
  const settled = computed(() => settledOn(now.value, calendars.value.tse))
  const round = useQuery({
    queryKey: computed(() => ['price-adjustments-in', venue.value, settled.value] as const),
    queryFn: () => askAdjustments(client, venue.value!, settled.value, calendars.value.tse),
    enabled: computed(() => venue.value !== null),
    staleTime: Infinity,
    gcTime: PRICES_KEPT_MS,
    refetchInterval: ({ state }) =>
      state.status === 'error' ? retryAfter(state.errorUpdateCount) : false,
  })
  const known = useQuery({
    // Read again once the round is over.
    queryKey: computed(() => ['rescales', toValue(id), settled.value, round.isSuccess.value]),
    queryFn: async () =>
      factorsOf(
        (await marketDaysDb.adjustments(venue.value!))?.events ?? [],
        parseInstrumentId(toValue(id)).code,
      ),
    enabled: computed(() => venue.value !== null),
    staleTime: Infinity,
    // Those of another security are none of this one's.
    placeholderData: (before, query) => (query?.queryKey[1] === toValue(id) ? before : undefined),
  })
  return {
    /** `undefined` for a moment, until what is known has been read. */
    data: computed(() =>
      venue.value === null || known.isError.value ? NO_RESCALES : known.data.value,
    ),
    /** `missing`: an ex-dividend may still pass for a fall. */
    state: computed((): 'all' | 'coming' | 'missing' => {
      if (venue.value === null) return 'all'
      if (known.isError.value || round.isError.value) return 'missing'
      return round.isSuccess.value ? 'all' : 'coming'
    }),
  }
}

export interface ChipAnswer {
  id: InstrumentId
  dataset: ChipDataset
  /** `undefined` until it is known; `null` when the source has nothing on the security. */
  data: ChipSeries | null | undefined
  failed: boolean
}

/**
 * The histories kept from another group, page or visit, and the rest fetched and kept. `version`
 * is what they are good for; without one (no exchange report to key them by), for a while.
 * Without a working store everything is fetched.
 */
async function storedHistories(
  ids: readonly InstrumentId[],
  version: string | null,
  fetch: (missing: InstrumentId[]) => Promise<Partial<Record<InstrumentId, DailyHistory>>>,
): Promise<Partial<Record<InstrumentId, DailyHistory>>> {
  const now = Date.now()
  const stored = await dailyHistoryDb.load(ids).catch(() => [])
  const all: Partial<Record<InstrumentId, DailyHistory>> = {}
  for (const one of stored) {
    const good = version === null ? now - one.at < REFERENCE_STALE_MS : one.version === version
    if (good) all[one.id] = one.history
  }
  const missing = ids.filter((id) => !all[id])
  if (missing.length === 0) return all
  const fetched = await fetch(missing)
  const kept = missing.flatMap((id) => {
    const history = fetched[id]
    return history ? [{ id, version: version ?? '', at: now, history }] : []
  })
  await dailyHistoryDb.save(kept).catch((error: unknown) => {
    console.warn('[tickside] could not keep the daily bars', error)
  })
  return { ...all, ...fetched }
}

/**
 * What the features (`core/compute/stock-features`) of a watchlist group are judged on. Prices: one candle request per
 * exchange and the exchange's price adjustments, once a trading day; the live quote does the
 * rest. For Taiwan stocks also what they share with their market and sector (each sector's daily
 * bars once a trading day, one sector after another), and those companions' moves every minute of the session. Chips: two small requests per Taiwan security, one after another, once a day each.
 * Nothing runs unless `enabled`.
 */
export function useStockChanges(
  ids: MaybeRefOrGetter<readonly InstrumentId[]>,
  enabled: MaybeRefOrGetter<boolean>,
  /** The user is waiting for these few: not one after another, nor behind a group's. */
  { atOnce = false }: { atOnce?: boolean } = {},
) {
  const client = useQueryClient()
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
  const calendars = useMarketCalendars()
  const holidays = computed(() => calendars.value.tse)

  // Moves when the day's closes are due, and again in the evening, by when they are final.
  const settled = computed(() => settledOn(now.value, holidays.value))

  const venues = computed(() => {
    const groups = new Map<ListingVenue | null, InstrumentId[]>()
    if (!toValue(enabled)) return []
    for (const id of toValue(ids)) {
      const venue = listingVenueOf(id)
      groups.set(venue, [...(groups.get(venue) ?? []), id])
    }
    return [...groups]
  })
  const adjusted = (venue: ListingVenue) =>
    askAdjustments(client, venue, settled.value, holidays.value)
  const prices = useQueries({
    queries: computed(() =>
      venues.value.map(([venue, list]) => ({
        // Bars fetched during the session end with an unfinished one, which is good only until
        // the next day: the day whose closes are due moves the key on.
        queryKey: [
          'daily-history',
          venue,
          venue && settled.value,
          list.toSorted().join('|'),
        ] as const,
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          storedHistories(list, venue ? settled.value : null, async (missing) => {
            if (venue) await adjusted(venue)
            signal.throwIfAborted()
            const source = { store: marketDaysDb, holidays: holidays.value }
            return fetchDailyHistories(missing, { venue, ...source, signal })
          }),
        gcTime: PRICES_KEPT_MS,
        staleTime: venue ? Infinity : REFERENCE_STALE_MS,
        refetchInterval: ({ state }: { state: { status: string; errorUpdateCount: number } }) =>
          state.status === 'error'
            ? retryAfter(state.errorUpdateCount)
            : venue
              ? false
              : REFERENCE_STALE_MS,
      })),
    ),
  })

  const listings = computed(() =>
    venues.value.flatMap(([venue, list]) => (venue ? [{ venue, list }] : [])),
  )
  const sectorIds = useQueries({
    queries: computed(() =>
      listings.value.map(({ venue, list }) => ({
        queryKey: ['stock-sectors', venue, list.toSorted().join('|')] as const,
        queryFn: ({ signal }: { signal: AbortSignal }) => fetchSectorIds(list, venue, signal),
        staleTime: SECTOR_IDS_STALE_MS,
        gcTime: SHARES_KEPT_MS,
        refetchInterval: ({ state }: { state: { status: string; errorUpdateCount: number } }) =>
          state.status === 'error' ? retryAfter(state.errorUpdateCount) : false,
      })),
    ),
  })
  /** The sectors the list needs, each with its stocks here; per exchange those without one. */
  const sharing = computed(() =>
    listings.value.flatMap(({ venue, list }, i) => {
      const known = sectorIds.value[i]?.data
      if (!known) return []
      const bySector = new Map<string | null, InstrumentId[]>()
      for (const id of list) {
        const sector = known[id] ?? null
        bySector.set(sector, [...(bySector.get(sector) ?? []), id])
      }
      return [...bySector].map(([sector, members]) => ({ venue, sector, members }))
    }),
  )
  // Once a day, when it is final: until then yesterday's fit is the one that judges today.
  const fitted = computed(() => latestDue('marketDaysFinal', now.value, holidays.value))
  const shares = useQueries({
    queries: computed(() =>
      sharing.value.map(({ venue, sector, members }) => ({
        // A sector is fetched whole, so it is the same one whichever of its stocks are listed.
        queryKey: [
          'sector-shares',
          1,
          venue,
          sector ?? members.toSorted().join('|'),
          fitted.value,
        ] as const,
        queryFn: ({ signal }: { signal: AbortSignal }): Promise<SectorShares> =>
          oneSector(async () => {
            await adjusted(venue)
            signal.throwIfAborted()
            const source = { store: marketDaysDb, holidays: holidays.value, signal }
            const listed = SECTORS.find(({ id }) => id === sector)
            return listed
              ? fetchSectorShares(listed, source)
              : fetchMarketShares(members, venue, source)
          }, signal),
        staleTime: Infinity,
        gcTime: SHARES_KEPT_MS,
        refetchInterval: ({ state }: { state: { status: string; errorUpdateCount: number } }) =>
          state.status === 'error' ? retryAfter(state.errorUpdateCount) : false,
      })),
    ),
  })
  const relativeReferences = computed(() => {
    const all: Partial<Record<InstrumentId, RelativeReference>> = {}
    for (const [i, { members }] of sharing.value.entries()) {
      const known = shares.value[i]?.data
      for (const id of known ? members : []) {
        const reference = relativeReferenceOf(known!, id)
        if (reference) all[id] = reference
      }
    }
    return all
  })
  const companionIds = computed(() =>
    [
      ...new Set(
        Object.values(relativeReferences.value).flatMap((reference) =>
          reference ? [reference.index, ...reference.peers] : [],
        ),
      ),
    ].toSorted(),
  )
  const companionPace = usePollWhileOpen(COMPANION_POLL_MS, () => companionIds.value.map(venueOf))
  const companions = useQuery({
    queryKey: computed(() => ['companion-moves', companionIds.value.join('|')] as const),
    queryFn: ({ signal }) => fetchCompanionMoves(companionIds.value, signal),
    enabled: computed(() => companionIds.value.length > 0),
    staleTime: COMPANION_POLL_MS,
    refetchInterval: computed(() => {
      const pace = companionPace.value
      return ({ state }: { state: { status: string; errorUpdateCount: number } }) =>
        pace || (state.status === 'error' ? retryAfter(state.errorUpdateCount) : false)
    }),
  })

  const fetchSeries = async (
    dataset: ChipDataset,
    id: InstrumentId,
    due: string,
  ): Promise<ChipSeries | null> => {
    const options = { holidays: holidays.value, needs: due, unhurried: !atOnce }
    return dataset === 'institutional'
      ? institutionalSeries(await askPostClose(client, institutionalDays, id, options))
      : marginSeries(await askPostClose(client, marginDays, id, options))
  }
  const wanted = computed(() =>
    toValue(enabled)
      ? CHIP_DATASETS.flatMap((dataset) =>
          toValue(ids)
            .filter(hasStockChips)
            .map((id) => ({
              id,
              dataset,
              due: latestDue(dataset, now.value, holidays.value),
            })),
        )
      : [],
  )
  const chips = useQueries({
    queries: computed(() =>
      wanted.value.map(({ id, dataset, due }) => {
        const late = (data: ChipSeries | null | undefined) => !!data && data.date.at(-1)! < due
        return {
          queryKey: ['chip-series', dataset, id, due] as const,
          queryFn: ({ signal }: { signal: AbortSignal }) =>
            atOnce
              ? fetchSeries(dataset, id, due)
              : paced(() => fetchSeries(dataset, id, due), signal),
          // For minutes after publishing Yahoo alternates between two days (data-sources §11): the
          // day due is final, an older one is asked again.
          staleTime: (query: { state: { data?: ChipSeries | null } }) =>
            late(query.state.data) ? RETRY_MS : Infinity,
          gcTime: CHIPS_KEPT_MS,
          refetchInterval: ({
            state,
          }: {
            state: {
              status: string
              data?: ChipSeries | null
              errorUpdateCount: number
              dataUpdateCount: number
            }
          }) =>
            state.status === 'error' || late(state.data)
              ? retryAfter(state.errorUpdateCount + state.dataUpdateCount)
              : false,
        }
      }),
    ),
  })

  return {
    now,
    calendars,
    histories: computed(() => {
      const all: Partial<Record<InstrumentId, DailyHistory>> = {}
      for (const query of prices.value) Object.assign(all, query.data)
      return all
    }),
    /** Per exchange (`null`: everything else), what is still to come or did not. */
    priceStates: computed(() =>
      venues.value.map(([, list], i) => ({
        ids: list,
        pending: prices.value[i]?.data === undefined && !prices.value[i]?.isError,
        failed: prices.value[i]?.data === undefined && prices.value[i]?.isError === true,
      })),
    ),
    relatives: relativeReferences,
    /** The companions' moves; those of the peers of a list just left never stand in for others'. */
    companions: computed(() => companions.data.value ?? {}),
    relativeStates: computed(() => [
      ...listings.value.flatMap(({ list }, i) => {
        const { data, isError } = sectorIds.value[i] ?? {}
        return data ? [] : [{ ids: list, pending: !isError, failed: isError === true }]
      }),
      ...sharing.value.map(({ members }, i) => {
        const { data, isError } = shares.value[i] ?? {}
        const some = members.some((id) => relativeReferences.value[id])
        return {
          ids: members,
          pending: data ? some && companions.isPending.value : !isError,
          failed: data ? some && companions.isLoadingError.value : isError === true,
        }
      }),
    ]),
    chips: computed(() =>
      wanted.value.map(({ id, dataset }, i): ChipAnswer => ({
        id,
        dataset,
        data: chips.value[i]?.data,
        failed: chips.value[i]?.data === undefined && chips.value[i]?.isError === true,
      })),
    ),
  }
}
