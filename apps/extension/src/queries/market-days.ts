import { useQuery, useQueryClient, type QueryClient } from '@tanstack/vue-query'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, shallowRef, toValue, type MaybeRefOrGetter } from 'vue'

import { isSourceError } from '@tickside/core/data/http/errors'
import { background } from '@tickside/core/data/http/rate-limiter'
import { taipeiDate, type HolidayCalendar } from '@tickside/core/domain/market'
import { LISTING_VENUES, type DateState, type ListingVenue } from '@tickside/core/domain/market-day'
import { previousTaiwanTradingDate } from '@tickside/core/domain/publication'
import {
  fillAdjustments,
  fillMarketDays,
  latestMarketDay,
  marketDaysStart,
  type FillProgress,
} from '@tickside/core/services/market-days'
import { takeTurn } from '@/platform/exclusive'
import { marketDaysDb } from '@/platform/market-days-db'

import { taiwanHolidaysQuery } from './calendars'
import { seedListed, seedMarket } from './market-seed'

/** While days come in, how often what is made of them is worked out again. */
export const FILLING_REFRESH_MS = 3_000
/** The latest day is due but not out: ask again. */
const AWAITING_RETRY_MS = 10 * 60_000
/**
 * More days than this behind, the whole market's history comes from Yahoo at once (12 seconds),
 * rather than a day a request from the exchange; what Yahoo lacks still comes from there. When
 * Yahoo cannot be reached the exchange has it all too, but that takes minutes: see `ask`.
 */
const SEED_BEYOND = 5
/** An exchange gives four days every ten seconds. */
export const SECONDS_PER_DAY = 2.5
/** Adjustments asked for while the history comes in: one round of the exchange's reports. */
const FIRST_ADJUSTED_DAYS = 179

/**
 * The latest trading day when it was agreed to go on without Yahoo, for as long as this page
 * lives: leaving the screen and coming back goes on with it, and another day asks again.
 */
const agreedOn = shallowRef<string | null>(null)

/** Yahoo did not give the history (`cause`); the exchange would take `days` requests for it. */
export class HistoryUnavailableError extends Error {
  override readonly name = 'HistoryUnavailableError'
  constructor(
    readonly days: number,
    cause: unknown,
  ) {
    super('the market history did not come from Yahoo', { cause })
  }
}

/** Only without Yahoo are the exchanges a way out: not when one of them failed, or the disk is full. */
const historyFailure = (cause: unknown, days: number) =>
  isSourceError(cause) && cause.source === 'yahoo'
    ? new HistoryUnavailableError(days, cause)
    : cause

/** Yahoo's history is 361 trading days long: older ones are no reason to ask it again. */
const SEED_DAYS = 340
/** A failed request (offline, the exchange busy): go on from there. */
const FAILED_RETRY_MS = 2 * 60_000

/**
 * The key of what is made of an exchange's saved days. All of it is worked out again when days
 * have come in, whoever asked for them and whether or not it is on screen just then: a page left
 * halfway through a download that another one finished must not come back to the half.
 */
export const madeOfMarketDays = <T extends readonly unknown[]>(venue: ListingVenue, ...what: T) =>
  ['market-days-made', venue, ...what] as const

/** Trading days and the holidays they skip, for `latest`: the last day whose closes are due. */
function useTradingCalendar() {
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
  const year = computed(() => Number(taipeiDate(now.value).slice(0, 4)))
  const thisYear = useQuery(computed(() => taiwanHolidaysQuery(year.value)))
  const lastYear = useQuery(computed(() => taiwanHolidaysQuery(year.value - 1, background)))
  const holidays = computed<HolidayCalendar>(
    () => new Set([...(lastYear.data.value ?? []), ...(thisYear.data.value ?? [])]),
  )
  // Without a schedule every weekday is asked for; that costs a request per holiday, once.
  // Offline the schedule is paused, not coming: the saved days must show all the same.
  // Last year's is not waited for, as on a first visit it queues for half a minute: without it a
  // holiday is found out to be one by its having no data.
  const ready = computed(() => !thisYear.isLoading.value)
  const latest = computed(() => latestMarketDay(now.value, holidays.value))
  return { holidays, ready, latest }
}

/** How many of the `count` trading days up to `latest` are not in `settled`. */
export function missingDays(
  settled: ReadonlyMap<string, DateState>,
  {
    count,
    latest,
    from,
    holidays,
  }: { count: number; latest: string; from: string; holidays?: HolidayCalendar },
): number {
  let [days, missing, date] = [0, 0, latest]
  for (; days < count && date >= from; date = previousTaiwanTradingDate(date, holidays)) {
    const state = settled.get(date)
    if (state === 'closed') continue
    days += 1
    if (!state) missing += 1
  }
  return missing
}

/** The latest half year's price adjustments, saved as soon as they are in; whether they came. */
const adjustAhead = (client: QueryClient, venue: ListingVenue, to: string, signal: AbortSignal) =>
  takeTurn(`price-adjustments:${venue}`, { signal, onHandover: () => {} }, () => {
    const from = new Date(Date.parse(`${to}T00:00:00Z`) - FIRST_ADJUSTED_DAYS * 86_400_000)
    const span = { from: from.toISOString().slice(0, 10), to }
    return fillAdjustments(venue, span, marketDaysDb, { signal })
  }).then(
    () => {
      void client.invalidateQueries({ queryKey: madeOfMarketDays(venue) })
      return true
    },
    () => false,
  )

/**
 * Keeps one exchange's latest `count` trading days on this device (ADR 0025) while something
 * shows what is made of them. A first visit takes the last year and a half from Yahoo; days older
 * than that fill in over minutes, and leaving stops them until the next visit. The popup and the
 * side panel take turns, and the one waiting shows what the other saves.
 */
export function useMarketDaysFill(
  venue: MaybeRefOrGetter<ListingVenue>,
  count: MaybeRefOrGetter<number>,
  {
    enabled = true,
    ask = false,
  }: {
    enabled?: MaybeRefOrGetter<boolean>
    /**
     * Without Yahoo the days take minutes: fail with a {@link HistoryUnavailableError} instead of
     * going on, until `agree` is called.
     */
    ask?: boolean
  } = {},
) {
  const { holidays, ready, latest } = useTradingCalendar()

  const agreed = computed(() => ask && agreedOn.value === latest.value)

  const client = useQueryClient()
  const progress = shallowRef<FillProgress | null>(null)
  const fill = useQuery({
    // `latest` moves on when a new day's closes are due: a page left open then asks for them.
    queryKey: computed(
      () =>
        ['market-days-fill', toValue(venue), toValue(count), latest.value, agreed.value] as const,
    ),
    queryFn: async ({ queryKey: [, of, days, , withoutYahoo], signal }) => {
      progress.value = null
      const behind = async (one = of) => {
        const wanted = { count: Math.min(days, SEED_DAYS), latest: latest.value }
        const from = marketDaysStart(one)
        const settled = await marketDaysDb.dates(one)
        return missingDays(settled, { ...wanted, from, holidays: holidays.value })
      }
      const missing = withoutYahoo ? 0 : await behind()
      let justAdjusted = false
      if (missing > SEED_BEYOND) {
        // Alongside, as the exchange can take a minute over them; what fails is asked for again
        // below, which says so.
        const ahead = new AbortController()
        const either = AbortSignal.any([signal, ahead.signal])
        const needed = async () => {
          const missed = await Promise.all(LISTING_VENUES.map((one) => behind(one)))
          const venues = LISTING_VENUES.filter((_, i) => missed[i]! > SEED_BEYOND)
          return venues.includes(of) ? venues : []
        }
        /** Why there is no history of this exchange, if so. */
        const seed = async (): Promise<unknown> => {
          try {
            const holding = { holidays: holidays.value, needed, signal }
            const { venues, failures } = await seedMarket(client, holding)
            // Begun for the other exchange, while another page had the turn: this one is left out.
            if (!venues.includes(of) && (await behind()) > SEED_BEYOND) {
              signal.throwIfAborted()
              return await seed()
            }
            return failures[of]
          } catch (error) {
            return error
          }
        }
        const seeding = seed()
        const adjusting = seedListed().then(() =>
          either.aborted ? false : adjustAhead(client, of, latest.value, either),
        )
        const cause = await seeding
        signal.throwIfAborted()
        if (cause !== undefined) {
          // Going day by day asks for them by itself, and does not wait for them.
          ahead.abort()
          if (ask) throw historyFailure(cause, missing)
          console.warn('[tickside] going on without the market history at once', cause)
        }
        justAdjusted = await adjusting
      }
      signal.throwIfAborted()
      return takeTurn(`market-days:${of}`, { signal, onHandover: () => {} }, () =>
        fillMarketDays({
          venue: of,
          count: days,
          store: marketDaysDb,
          holidays: holidays.value,
          signal,
          askAgain: !justAdjusted,
          onProgress: (next) => {
            if (!signal.aborted) progress.value = next
          },
        }),
      ).finally(() => {
        void client.invalidateQueries({ queryKey: madeOfMarketDays(of) })
      })
    },
    enabled: computed(() => ready.value && toValue(enabled)),
    staleTime: Infinity,
    refetchInterval: (query) => {
      if (query.state.status === 'error') return FAILED_RETRY_MS
      return query.state.data?.awaiting ? AWAITING_RETRY_MS : false
    },
  })
  const agree = () => {
    agreedOn.value = latest.value
  }
  return { fill, progress, holidays, ready, latest, agree }
}
