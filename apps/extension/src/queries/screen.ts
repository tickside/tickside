import { useQueries, useQuery, useQueryClient, type QueryClient } from '@tanstack/vue-query'
import { useIntervalFn, useNow } from '@vueuse/core'
import {
  computed,
  onScopeDispose,
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
  type ShallowRef,
} from 'vue'

import { isBarInProgress } from '@tickside/core/compute/live-bars'
import { hourlyReader, type Bars } from '@tickside/core/compute/patterns/bars'
import {
  chartOf,
  DAY_LENGTHS,
  optionsOf,
  PATTERNS,
  type Chart,
} from '@tickside/core/compute/patterns/patterns'
import { kindOf, type StagedMatch, type StageKind } from '@tickside/core/compute/patterns/stage'
import { chartsOn, finderOf, patternsIn, type Shape } from '@tickside/core/compute/patterns/search'
import type { Strictness } from '@tickside/core/compute/patterns/trend-lines'
import { daysNeeded, holds, type Condition } from '@tickside/core/compute/stock-features/condition'
import type { StockHistory } from '@tickside/core/compute/stock-features/history'
import {
  marketHistories,
  pricesOf,
  screenAll,
  tradedRows,
  type TradedRow,
} from '@tickside/core/compute/stock-features/screen'
import type { Candle } from '@tickside/core/domain/candle'
import { instrumentId, venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import {
  LISTING_VENUES,
  type ListingVenue,
  type MarketDay,
  type PriceAdjustment,
} from '@tickside/core/domain/market-day'
import type { RankingMarket } from '@tickside/core/domain/ranking'
import { loadMarketDays } from '@tickside/core/services/market-days'
import { sessionsMissing } from '@tickside/core/services/market-hours'
import type { MarketFetchProgress } from '@tickside/core/services/market-seed'
import { marketDaysDb } from '@/platform/market-days-db'

import { useMarketCalendars } from './calendars'
import { companyDatasetsOf, useCompanies, type CompanyDataset } from './companies'
import { useIndustries } from './company-months'
import { useExDates } from './exchange-tables'
import {
  FILLING_REFRESH_MS,
  HistoryUnavailableError,
  madeOfMarketDays,
  SECONDS_PER_DAY,
  useMarketDaysFill,
} from './market-days'
import { renewHours, withSavedHours, type KeptHours } from './market-hours'
import { seedPreview, seedProgress } from './market-seed'
import { sheetDaysOf, useMarketSheets } from './market-sheets'
import { usePollWhileOpen } from './poll'

/** 60 分 K、日 K、週 K. */
export type ScreenPeriod = '60m' | 'd' | 'w'
export const SCREEN_PERIODS: readonly ScreenPeriod[] = ['60m', 'd', 'w']

/**
 * Beyond the days a condition takes: a stock that did not trade on some of them needs older ones.
 * With 60 days for a 60-day average, 186 of TPEx's 903 stocks could not be told; ten more leave
 * hardly any (2026-12-24).
 */
const SPARE_DAYS = 10
/** Trading days that patterns of each period reach back: half a year of days, a year of weeks. */
const PATTERN_DAYS: Readonly<Record<ScreenPeriod, number>> = {
  '60m': 60,
  d: Math.max(...DAY_LENGTHS) + SPARE_DAYS,
  w: 340,
}
/** With this share of the days asked for, those still to come can wait for their adjustments. */
const ENOUGH = 0.9
/** While they trade, hourly bars are good for as long as one is in the making. */
const HOURS_STALE_MS = 30 * 60_000
/** After a failure, and after the close until the day's last bars are in. */
const HOURS_RETRY_MS = 2 * 60_000
const HOURS_KEY = ['market-hours'] as const
/** Charts gone through at once while counting patterns: about a frame. */
const COUNTED_AT_ONCE = 50

export type { MarketFetchProgress }

/** An exchange missing from the result, or not up to date. */
export interface FailedVenue {
  venue: ListingVenue
  error: unknown
  /** There is nothing of it. */
  none: boolean
  /** For want of its hourly bars; the closes are there. */
  hourly?: boolean
  /** Being asked again. */
  retrying: boolean
}

export interface ScreenWish {
  market: RankingMarket
  period: ScreenPeriod
  /** `null`: any. */
  shape: Shape | null
  strictness: Strictness
  /** Only those this far along; of a shape without stages, none are. */
  stage?: StageKind | null
  /** Judged on daily closes, whatever the period of the shape. */
  conditions: readonly Condition[]
  /** Kept out by none of these: those that meet more of them come first (加分). */
  bonuses?: readonly Condition[]
  /** Asked about with `countOf` alone, which has what they take fetched. */
  looking?: readonly Condition[]
  /** In any of these; none: all. */
  industries: readonly string[]
  /** The one a drawing was taken from (像這檔的), which is no answer to itself. */
  except?: InstrumentId | null
}

type LastErrors = Record<ListingVenue, ShallowRef<Error | null>>
const lastErrorsKept = new WeakMap<QueryClient, LastErrors>()
/**
 * What each exchange failed with, until it has given its days: asking again, as every two minutes
 * and on coming back to 選股, takes its error away.
 */
function lastErrorsOf(client: QueryClient): LastErrors {
  const known = lastErrorsKept.get(client) ?? { tse: shallowRef(null), otc: shallowRef(null) }
  lastErrorsKept.set(client, known)
  return known
}

/** Trading days of closes to have for `wish`. */
export const screenDaysOf = ({
  period,
  conditions,
  bonuses = [],
}: Pick<ScreenWish, 'period' | 'conditions' | 'bonuses'>) =>
  Math.max(
    PATTERN_DAYS[period],
    ...[...conditions, ...bonuses].map((one) => daysNeeded(one) + SPARE_DAYS),
    // Of the reports by stock too, whose days are told by those of the closes: each exchange may be
    // a day ahead of the other, and the newest not out.
    ...[...sheetDaysOf([...conditions, ...bonuses]).values()].map((days) => days + 2),
  )

interface VenueStocks {
  /** The latest days kept, oldest first. */
  days: MarketDay[]
  /** By code, adjusted by what is known. */
  stocks: Map<string, StockHistory>
  adjustments: readonly PriceAdjustment[]
  /** Whether that is all of it. */
  adjusted: boolean
}

export interface ScreenRow extends Omit<TradedRow, 'code'> {
  id: InstrumentId
  /** Its bars of the period asked about, for a chart; `null` when there are too few. */
  bars: Bars | null
  /** Where the shape was found; `null` without one. */
  match: StagedMatch | null
  /** By bonus condition, in the order given, whether it is met; `null`: too little to tell. */
  bonuses: readonly (boolean | null)[]
}

/** How many bonuses it meets. */
export const metOf = ({ bonuses }: Pick<ScreenRow, 'bonuses'>) => bonuses.filter(Boolean).length

export interface Screening {
  /** The trading day judged; `null` until the first is in. */
  date: string | null
  /** Those that meet the most bonuses first, then the most alike, then the most traded. */
  rows: ScreenRow[]
  /** None is alike enough to a drawing: `rows` are those that come nearest. */
  closest: boolean
  /** Stocks looked at. */
  total: number
  /**
   * Stocks, of the industries asked about, too new for a condition or the shape to tell, not
   * traded that day, or without hourly bars to go by.
   */
  unknown: number
  /** How many meet each condition by itself, in the order given. */
  alone: number[]
  /** How many more there would be without each condition. */
  without: number[]
  /** How many are how far along, whichever stage is asked for; all 0 for a shape without stages. */
  stages: Record<StageKind, number>
  /** Industries of what is found before any is picked, the most first; empty until known. */
  industries: { name: string; count: number }[]
}

export const NO_STAGES: Readonly<Record<StageKind, number>> = {
  forming: 0,
  'near-up': 0,
  'near-down': 0,
  'past-up': 0,
  'past-down': 0,
}
const NO_BONUSES: readonly Condition[] = []
/** Of any stock: there is no such metric. */
const NOT_KNOWN: Condition = { metric: '', op: '>', than: 0 }
/** So many of those that come nearest, when none is alike enough. */
const CLOSEST = 10

const byId = <T>(venue: ListingVenue, entries: Iterable<readonly [string, T]>) =>
  [...entries].map(([code, value]) => [instrumentId(venue, code), value] as const)

/**
 * The common stocks that look like `shape` and meet every condition on the latest trading day kept
 * for all of them (ADR 0027), judged on this device from the whole market's closes (ADR 0025).
 * The closes are fetched while this is on screen: some 12 seconds the first time, one request an
 * exchange each day after.
 */
export function useScreen(wish: MaybeRefOrGetter<ScreenWish>) {
  const client = useQueryClient()
  // Apart, so that changing one works out again only what depends on it.
  const market = computed(() => toValue(wish).market)
  const period = computed(() => toValue(wish).period)
  const shape = computed(() => toValue(wish).shape)
  const strictness = computed(() => toValue(wish).strictness)
  const conditions = computed(() => toValue(wish).conditions)
  const bonuses = computed(() => toValue(wish).bonuses ?? NO_BONUSES)
  const stage = computed(() => toValue(wish).stage ?? null)
  const within = computed(() => toValue(wish).industries)
  const except = computed(() => toValue(wish).except ?? null)
  const options = computed(() => optionsOf(period.value, strictness.value))

  const venues = computed(() =>
    LISTING_VENUES.filter((venue) => market.value === 'all' || venue === market.value),
  )
  const count = computed(() =>
    screenDaysOf({
      period: period.value,
      conditions: conditions.value,
      bonuses: bonuses.value,
    }),
  )
  // One each whether wanted or not: composables cannot come and go with the choice.
  const fills = LISTING_VENUES.map((venue) => ({
    venue,
    ...useMarketDaysFill(venue, count, {
      enabled: computed(() => venues.value.includes(venue)),
      ask: true,
    }),
  }))
  const active = computed(() => fills.filter(({ venue }) => venues.value.includes(venue)))
  const lastErrors = lastErrorsOf(client)
  for (const { venue, fill } of fills) {
    watch(
      [fill.error, fill.isSuccess],
      ([error, done]) => {
        if (error || done) lastErrors[venue].value = error
      },
      { immediate: true, flush: 'sync' },
    )
  }

  const stored = useQueries({
    // Made anew each time, and thousands of objects: following every one of them costs seconds.
    shallow: true,
    queries: computed(() =>
      active.value.map(({ venue, fill, holidays, ready }) => ({
        queryKey: madeOfMarketDays(venue, 'stocks', count.value),
        queryFn: async (): Promise<VenueStocks> => {
          const { days, adjustments, adjusted } = await loadStocks(
            venue,
            count.value,
            holidays.value,
          )
          const histories = marketHistories(days, adjustments)
          return {
            days,
            stocks: new Map([...histories].map(([code, daily]) => [code, pricesOf(daily)])),
            adjustments,
            adjusted,
          }
        },
        enabled: ready.value,
        staleTime: Infinity,
        // Reads this device only.
        networkMode: 'always' as const,
        // Some 2,000 stocks: comparing them one by one to keep what is equal costs more than it saves.
        structuralSharing: false,
        // Tens of MB for a year: let go soon after leaving.
        gcTime: 60_000,
        refetchInterval: fill.isFetching.value ? FILLING_REFRESH_MS : (false as const),
      })),
    ),
  })
  for (const { venue, holidays } of fills) {
    // They may arrive late, and decide which dates are gaps.
    watch(holidays, () => {
      void client.invalidateQueries({ queryKey: madeOfMarketDays(venue, 'stocks') })
    })
  }

  // Each step by itself, so that a query merely starting or ending judges nothing again: that
  // takes some 150 ms for a year of both exchanges.
  const loaded = LISTING_VENUES.map((venue) =>
    computed<VenueStocks | undefined>((before) => {
      const query = stored.value[active.value.findIndex((of) => of.venue === venue)]
      // More days are being read, for a condition that takes them: those there were do meanwhile.
      const data = query && (query.data ?? before)
      // Read while the exchanges change, the queries may still be those of the ones before.
      return data?.days.at(-1)?.venue === venue ? data : undefined
    }),
  )
  /** The latest day there are closes of. One exchange may be a day ahead: both go by the same. */
  const closedOn = computed(
    () =>
      loaded.flatMap(({ value }) => (value ? [value.days.at(-1)!.date] : [])).toSorted()[0] ?? null,
  )
  /** The market's reports by stock: fetched for what the list depends on, not for what is shown. */
  const depended = computed(() => [...conditions.value, ...bonuses.value])
  const sheetDays = computed(() => sheetDaysOf(depended.value))
  const sheets = useMarketSheets({
    wanted: depended,
    looked: computed(() => toValue(wish).looking ?? []),
    among: venues,
    closedOn,
    daysOf: (venue) => loaded[LISTING_VENUES.indexOf(venue)]!.value?.days,
    areClosesComing: (venue) => isToCome(venue),
    holidays: fills[0]!.holidays,
  })
  /** What there are not the days for on `day` cannot be told, whatever the days there are say. */
  const asTold = (venue: ListingVenue, day: string) => (condition: Condition) =>
    sheets.reaches(condition, venue, day) ? condition : NOT_KNOWN
  /** They come out hours after the closes: until then all is judged on the day before. */
  const date = computed(() => {
    const [closed, told] = [closedOn.value, sheets.latestOf(sheetDays.value.keys())]
    return closed !== null && told !== null && told < closed ? told : closed
  })

  /** Asked again for what it failed with, while there is something to look at: no news of it. */
  const isRetrying = ({ venue, fill, progress }: (typeof fills)[number]) =>
    fill.isFetching.value &&
    progress.value === null &&
    !!lastErrors[venue].value &&
    loaded.some(({ value }) => value)
  /** Nothing else is being fetched. */
  const onlyRetrying = computed(
    () =>
      active.value.some(isRetrying) &&
      active.value.every((of) => !of.fill.isFetching.value || isRetrying(of)),
  )

  const hourly = computed(() => period.value === '60m')
  const hoursProgress = shallowRef<MarketFetchProgress | null>(null)
  const hoursOpen = usePollWhileOpen(HOURS_STALE_MS, LISTING_VENUES)
  const calendars = useMarketCalendars()
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
  const missingOf = (at: number) =>
    // From when the computer's clock was ahead: there is no telling.
    at > Date.now() ? Infinity : sessionsMissing(new Date(at), new Date(), calendars.value.tse)
  /** Nothing has traded since, or it does now and has not for long. */
  const areGood = (at: number) =>
    missingOf(at) === 0 || (hoursOpen.value !== false && Date.now() - at < HOURS_STALE_MS)
  /** Looking for what is saved, which takes no time worth a word. */
  const readingHours = shallowRef(false)
  const hours = useQuery({
    queryKey: HOURS_KEY,
    queryFn: async ({ signal }) => {
      hoursProgress.value = null
      const before = client.getQueryData<KeptHours>(HOURS_KEY)
      readingHours.value = true
      // One day behind they do while newer ones come; more than that they are of another week.
      const saved = await withSavedHours(before, (at) => missingOf(at) <= 1).finally(() => {
        readingHours.value = false
      })
      signal.throwIfAborted()
      if (saved && saved !== before) client.setQueryData(HOURS_KEY, saved)
      return renewHours(saved, {
        isGood: areGood,
        holidays: fills[0]!.holidays.value,
        signal,
        onProgress: (next) => {
          if (!signal.aborted) hoursProgress.value = next
        },
      })
    },
    shallow: true,
    // What is saved needs no connection.
    networkMode: 'offlineFirst',
    // After the daily closes, which the first visit fetches from the same source.
    enabled: computed(
      () => hourly.value && date.value !== null && (!seedProgress.value || onlyRetrying.value),
    ),
    staleTime: computed(() => {
      // The clock, as nothing else tells that the market has closed since.
      const time = now.value.getTime()
      return ({ state }: { state: { data?: KeptHours } }) =>
        time > 0 && Object.values(state.data?.of ?? {}).some(({ at }) => !areGood(at))
          ? 0
          : Infinity
    }),
    refetchInterval: computed(() => {
      const [open, wanted, time] = [hoursOpen.value, venues.value, now.value.getTime()]
      return ({ state }: { state: { data?: KeptHours; status: string } }) => {
        if (!state.data) return state.status === 'error' && HOURS_RETRY_MS
        const { of, failures } = state.data
        const ats = wanted.map((venue) => (failures[venue] === undefined ? of[venue]?.at : null))
        if (ats.some((at) => at == null)) return HOURS_RETRY_MS
        const oldest = Math.min(...ats.map(Number))
        // Also before the open, when quotes move already and no bar does.
        if (time > 0 && missingOf(oldest) === 0) return false
        if (open === false) return HOURS_RETRY_MS
        // From when they were asked for, which may be well before this page was opened.
        return Math.max(1000, oldest + HOURS_STALE_MS - Date.now())
      }
    }),
    structuralSharing: false,
    gcTime: 5 * 60_000,
  })
  /** Why there are no hourly bars of an exchange, or not the latest. */
  const hoursFailure = (venue: ListingVenue): unknown =>
    hourly.value ? hours.data.value?.failures[venue] : undefined
  const hoursOf = (venue: ListingVenue) => hours.data.value?.of[venue]
  /** Of none of those asked about. */
  const noHours = computed(() => hourly.value && !venues.value.some(hoursOf))
  /** Of one of them neither bars nor why not: they are on their way. */
  const awaitingHours = computed(
    () =>
      noHours.value ||
      (hourly.value &&
        venues.value.some((venue) => !hoursOf(venue) && hoursFailure(venue) === undefined)),
  )

  const exDates = useExDates(hourly)

  /** By exchange, what the shape is looked for in. */
  const charts = LISTING_VENUES.map((venue, i) =>
    computed((): ReadonlyMap<InstrumentId, Chart> | null => {
      const [data, day] = [loaded[i]!.value, date.value]
      if (!data || day === null) return null
      if (!hourly.value) {
        return chartsKept(venue, data.stocks, day, period.value === 'w' ? 'w' : 'd')
      }
      const own = hoursOf(venue)
      if (!own) return null
      const asked = new Date(own.at)
      // Goes by the hours that are over, as a stock's own page does (`use-patterns.ts`).
      const over = (id: InstrumentId, candles: readonly Candle[]) => {
        const end = candles.at(-1)
        return end && isBarInProgress(id, '60m', end, asked, true) ? candles.slice(0, -1) : candles
      }
      const read = hourlyReader()
      const events = Map.groupBy(data.adjustments, ({ code }) => code)
      const all = [...own.bars].flatMap(([id, candles]) => {
        const bars = read(over(id, candles), events.get(id.slice(id.indexOf(':') + 1)) ?? [])
        return bars ? [{ id, bars, last: bars.date.at(-1)!.slice(0, 10) }] : []
      })
      // The latest day that most have traded on: minutes after the open only a few have.
      const days = all.map((one) => one.last).toSorted()
      const last = days[days.length >> 1] ?? ''
      return new Map(
        all
          // One that has not traded today would be compared by where it ended days ago; and what a
          // price going ex today is worth against yesterday's is only published after the close.
          .filter((one) => one.last >= last)
          .filter((one) => !exDates.value.get(one.id)?.some((on) => on > day && on <= one.last))
          .map(({ id, bars }) => [id, chartOf(bars)]),
      )
    }),
  )

  /** Datasets of companies: that the list depends on, and those looked at besides. */
  const wished = computed(() => companyDatasetsOf([...conditions.value, ...bonuses.value]))
  const companies = useCompanies(
    computed(() => new Set([...wished.value, ...companyDatasetsOf(toValue(wish).looking ?? [])])),
    venues,
  )
  /** `stocks` of one exchange with what `datasets` tell of them, as far as that is in. */
  const informed = (
    i: number,
    stocks: ReadonlyMap<string, StockHistory>,
    day: string,
    datasets: Iterable<CompanyDataset>,
    withSheets: boolean,
  ): ReadonlyMap<string, StockHistory> => {
    const { venue, readers } = companies.venues[i]!
    const known = [
      ...[...datasets].flatMap((one) => readers[one].value ?? []),
      ...(withSheets ? sheets.readers(venue) : []),
    ]
    // The very same: counts are kept with it.
    if (known.length === 0) return stocks
    return new Map(
      [...stocks].map(([code, history]) => {
        const at = history.prices?.date.lastIndexOf(day) ?? -1
        const close = at < 0 ? null : (history.prices!.traded?.[at] ?? null)
        const id = instrumentId(venue, code)
        return [code, Object.assign({}, history, ...known.map((read) => read(id, day, close)))]
      }),
    )
  }

  const judged = LISTING_VENUES.map((venue, i) =>
    computed(() => {
      const [data, day] = [loaded[i]!.value, date.value]
      if (
        !data ||
        day === null ||
        (hourly.value && !hoursOf(venue) && (!noHours.value || hoursFailure(venue) !== undefined))
      )
        return null
      const { days, adjustments } = data
      const stocks = informed(i, data.stocks, day, wished.value, sheetDays.value.size > 0)
      const wanted = conditions.value.map(asTold(venue, day))
      const at = days.findLastIndex((one) => one.date <= day)
      const own = days[at]
      const traded =
        own?.date === day
          ? byId(
              venue,
              tradedRows(own, data.stocks, data.stocks.keys(), adjustments).map((r) => [r.code, r]),
            )
          : []
      const found = screenAll(stocks, day, wanted)
      const idsOf = (codes: readonly string[]) =>
        new Set(codes.map((code) => instrumentId(venue, code)))
      return {
        day,
        stocks,
        days: at + 1,
        traded: new Map<InstrumentId, TradedRow>(traded),
        met: wanted.length === 0 ? new Set(traded.map(([id]) => id)) : idsOf(found.codes),
        allBut: found.allBut.map(idsOf),
        alone: found.alone,
        unknown: idsOf(found.unknown),
      }
    }),
  )

  /** And with what is only looked at: apart, so that a page of conditions judges nothing again. */
  const looked = judged.map((one, i) =>
    computed(() => {
      const data = one.value
      if (!data) return null
      const more = [...companyDatasetsOf(toValue(wish).looking ?? [])].filter(
        (dataset) => !wished.value.has(dataset),
      )
      const sheetsToo =
        sheetDays.value.size === 0 && sheetDaysOf(toValue(wish).looking ?? []).size > 0
      return { ...data, stocks: informed(i, data.stocks, data.day, more, sheetsToo) }
    }),
  )

  /** Of those that meet the conditions, which bonuses each meets too; apart, as they keep none out. */
  const extras = judged.map((one, i) =>
    computed(() => {
      const data = one.value
      if (!data || bonuses.value.length === 0) return null
      const wanted = bonuses.value.map(asTold(LISTING_VENUES[i]!, data.day))
      return new Map(
        [...data.met].map((id) => {
          const history = data.stocks.get(id.slice(id.indexOf(':') + 1))
          return [id, wanted.map((own) => (history ? holds(own, history, data.day) : null))]
        }),
      )
    }),
  )

  const finder = computed(() => (shape.value ? finderOf(shape.value, options.value) : null))
  /** Every stock in the shape, whatever its conditions: those change more often. */
  const shaped = computed(() => {
    const find = finder.value
    if (!find) return null
    const matches = new Map<InstrumentId, StagedMatch>()
    for (const { value } of charts) {
      for (const [id, chart] of value ?? []) {
        const match = id === except.value ? null : find(chart)
        if (match) matches.set(id, match)
      }
    }
    return matches
  })

  const { industries, error: industriesError, retry: retryIndustries } = useIndustries()
  /** Some are picked, but which stocks are in them is still to come: all are listed meanwhile. */
  const awaitingIndustries = computed(
    () => within.value.length > 0 && !industries.value && !industriesError.value,
  )
  const inIndustry = computed(() => {
    const [picked, all] = [new Set(within.value), industries.value]
    return (id: InstrumentId) => picked.size === 0 || !all || picked.has(all.get(id) ?? '')
  })

  /** For a drawing only: a pattern is either there or not. */
  const nearestOf = (ids: readonly InstrumentId[]) => {
    const find =
      shape.value?.kind === 'drawing' ? finderOf(shape.value, { ...options.value, least: 0 }) : null
    if (!find) return []
    return ids
      .filter((id) => id !== except.value && inIndustry.value(id))
      .flatMap((id) => {
        const chart =
          charts[LISTING_VENUES.findIndex((venue) => venue === venueOf(id))]?.value?.get(id)
        const match = chart && find(chart)
        return match ? [{ id, match }] : []
      })
      .toSorted((a, b) => b.match.score - a.match.score)
      .slice(0, CLOSEST)
  }

  const hasChart = (id: InstrumentId) => charts.some(({ value }) => value?.has(id))

  const result = computed((): Screening => {
    const parts = judged.flatMap(({ value }) => (value ? [value] : []))
    const matches = shaped.value
    const stageOf = (id: InstrumentId) => {
      const own = matches?.get(id)?.stage
      return own ? kindOf(own) : null
    }
    const looksRight = (id: InstrumentId) =>
      !shape.value ||
      ((matches?.has(id) ?? false) && (stage.value === null || stageOf(id) === stage.value))
    const found = parts.flatMap(({ met }) => [...met].filter(looksRight))
    const stages = { ...NO_STAGES }
    for (const id of parts.flatMap(({ met }) => [...met])) {
      const own = stageOf(id)
      if (own && inIndustry.value(id)) stages[own] += 1
    }
    const perIndustry = Map.groupBy(found, (id) => industries.value?.get(id))
    const rowOf = (id: InstrumentId, match: StagedMatch | null): ScreenRow[] => {
      const at = LISTING_VENUES.findIndex((venue) => venue === venueOf(id))
      const row = judged[at]?.value?.traded.get(id)
      if (!row) return []
      const { code: _, ...figures } = row
      return [
        {
          ...figures,
          id,
          bars: charts[at]!.value?.get(id)?.bars ?? null,
          match,
          bonuses: extras[at]!.value?.get(id) ?? [],
        },
      ]
    }
    const alike = found
      .filter(inIndustry.value)
      .flatMap((id) => rowOf(id, matches?.get(id) ?? null))
    const nearest = alike.length > 0 ? [] : nearestOf(parts.flatMap(({ met }) => [...met]))
    const rows = alike.length > 0 ? alike : nearest.flatMap(({ id, match }) => rowOf(id, match))
    return {
      date: date.value,
      rows: rows.toSorted(
        (a, b) =>
          metOf(b) - metOf(a) ||
          (b.match?.score ?? 0) - (a.match?.score ?? 0) ||
          b.turnover - a.turnover,
      ),
      closest: nearest.length > 0,
      stages,
      total: parts.reduce((sum, { traded }) => sum + traded.size, 0),
      unknown: parts
        .flatMap(({ met, unknown }) => [
          ...unknown,
          ...(shape.value ? [...met].filter((id) => id !== except.value && !hasChart(id)) : []),
        ])
        .filter(inIndustry.value).length,
      alone: conditions.value.map((_, i) =>
        parts.reduce((sum, { alone }) => sum + (alone[i] ?? 0), 0),
      ),
      without: conditions.value.map((_, i) =>
        parts.reduce(
          (sum, { allBut }) =>
            sum +
            [...(allBut[i] ?? [])].filter((id) => looksRight(id) && inIndustry.value(id)).length,
          0,
        ),
      ),
      industries: [...perIndustry]
        .flatMap(([name, ids]) => (name ? [{ name, count: ids.length }] : []))
        .toSorted((a, b) => b.count - a.count),
    }
  })

  const patternCounts = usePatternCounts(
    charts,
    options,
    (id) => judged.some(({ value }) => value?.met.has(id)) && inIndustry.value(id),
  )

  const fillError = (of: (typeof fills)[number]) =>
    of.fill.isFetching.value
      ? isRetrying(of)
        ? lastErrors[of.venue].value
        : null
      : of.fill.error.value
  const errorOf = (of: (typeof fills)[number], i: number) => {
    const error = fillError(of)
    return (
      (error instanceof HistoryUnavailableError ? error.cause : error) ??
      stored.value[i]?.error ??
      null
    )
  }
  /** Asked about and still being fetched or read, as against an exchange that has failed. */
  function isToCome(venue: ListingVenue): boolean {
    const at = active.value.findIndex((of) => of.venue === venue)
    if (at < 0) return false
    const { fill } = active.value[at]!
    if (isRetrying(active.value[at]!)) return false
    return !fill.isError.value && (!fill.isSuccess.value || stored.value[at]?.isFetching !== false)
  }
  /**
   * How many stocks meet `condition` by itself, picked or not, so that one can tell before picking
   * it; `null` where there are not the days it takes, `undefined` while an exchange or what is told
   * of its companies is to come, or did not.
   */
  function countOf(condition: Condition): number | null | undefined {
    const missing = [companies.loading.value, companies.failed.value]
    if ([...companyDatasetsOf([condition])].some((one) => missing.some((all) => all.has(one)))) {
      return undefined
    }
    const reports = sheetDaysOf([condition])
    const told = sheets.latestOf(reports.keys())
    // None at all, and none to come: not to be taken for no stocks.
    if (judged.every(({ value }) => !value)) return undefined
    let stocks = 0
    for (const [i, { value }] of looked.entries()) {
      if (!value) {
        if (isToCome(LISTING_VENUES[i]!)) return undefined
        continue
      }
      if (value.days < daysNeeded(condition)) return null
      const day = told !== null && told < value.day ? told : value.day
      if (!sheets.reaches(condition, LISTING_VENUES[i]!, day)) {
        return [...reports.keys()].some((one) => sheets.failed.value.has(one)) ? undefined : null
      }
      const own = countedAlone(value.stocks, day, condition)
      // Not one could be told, as of tables that are of another quarter: that is not none.
      if (own === undefined) return undefined
      stocks += own
    }
    return stocks
  }

  return {
    result,
    countOf,
    /** Any stock's bars of the period asked about, found or not; `null` while there are none. */
    barsOf: (id: InstrumentId): Bars | null =>
      charts[LISTING_VENUES.findIndex((venue) => venue === venueOf(id))]?.value?.get(id)?.bars ??
      null,
    /** By pattern id, how many of the stocks that meet the conditions are in it now. */
    patternCounts,
    /**
     * The first download, or the hourly bars': stocks in so far, of 0 until they are listed;
     * `null` when neither runs.
     */
    fetching: computed(
      () =>
        (onlyRetrying.value ? null : seedProgress.value) ??
        // Fetched again while they are on screen, those there are do meanwhile.
        (awaitingHours.value && hours.isFetching.value && !readingHours.value
          ? (hoursProgress.value ?? { stocks: 0, total: 0 })
          : null),
    ),
    /** Trading days there are of those the wish takes, of the exchange with the fewest. */
    days: computed(() => {
      // Those there are, not up to the day judged: one behind for the other exchange's sake.
      const parts = loaded.flatMap(({ value }) => (value ? [value.days.length] : []))
      // An exchange that has failed is said to be missing, and not waited for.
      const waited = active.value.filter((of) => {
        const at = LISTING_VENUES.indexOf(of.venue)
        return !!loaded[at]!.value || !(of.fill.isError.value || isRetrying(of))
      })
      return parts.length === 0 || parts.length < waited.length ? 0 : Math.min(...parts)
    }),
    daysNeeded: count,
    /** Per exchange still fetching days, how far it is; `null` while another page has the turn. */
    filling: computed(() =>
      active.value.flatMap((of): FillingVenue[] =>
        of.fill.isFetching.value && !isRetrying(of)
          ? [{ venue: of.venue, progress: of.progress.value }]
          : [],
      ),
    ),
    /** The day judged is not the latest whose closes are due. */
    behind: computed(
      () => date.value !== null && active.value.some(({ latest }) => date.value! < latest.value),
    ),
    /** Everything asked for is in; a stock still unknown then stays so. */
    complete: computed(
      () =>
        active.value.every(
          ({ fill }, i) =>
            fill.isSuccess.value && !fill.isFetching.value && stored.value[i]?.isFetching === false,
        ) &&
        !awaitingHours.value &&
        !awaitingIndustries.value &&
        !sheets.updating.value &&
        ![...wished.value].some((one) => companies.loading.value.has(one)),
    ),
    /** The day due but not published yet, if any. */
    awaiting: computed(
      () => active.value.map(({ fill }) => fill.data.value?.awaiting).find(Boolean) ?? null,
    ),
    failed: computed(() =>
      active.value.flatMap((of, i): FailedVenue[] => {
        const error = errorOf(of, i)
        const none = !loaded[LISTING_VENUES.indexOf(of.venue)]!.value
        if (error) return [{ venue: of.venue, error, none, retrying: isRetrying(of) }]
        const reason = noHours.value ? undefined : hoursFailure(of.venue)
        if (reason === undefined) return []
        const [old, retrying] = [hoursOf(of.venue), hours.isFetching.value]
        return [{ venue: of.venue, error: reason, none: !old, hourly: true, retrying }]
      }),
    ),
    /**
     * Yahoo cannot be reached, and the exchanges would take this many seconds for the same days:
     * say so and ask before `fetchFromExchange`. `null` otherwise.
     */
    exchangeSeconds: computed(() => {
      const days = active.value.flatMap((of) => {
        const error = fillError(of)
        return error instanceof HistoryUnavailableError ? [error.days] : []
      })
      return days.length > 0 ? Math.max(...days) * SECONDS_PER_DAY : null
    }),
    /** The exchanges that is of. */
    offered: computed(() =>
      active.value
        .filter((of) => fillError(of) instanceof HistoryUnavailableError)
        .map(({ venue }) => venue),
    ),
    fetchFromExchange: () => {
      // From here on it is news again.
      for (const last of Object.values(lastErrors)) last.value = null
      fills[0]!.agree()
    },
    /**
     * Some ex-dividends are not known yet (the exchange can take minutes over them): what is
     * found may change, and a fall on such a day looks like one.
     */
    unadjusted: computed(() => loaded.some(({ value }) => value && !value.adjusted)),
    /** When the hourly bars were fetched; `null` while they are not what is looked at. */
    hoursAt: computed(() => {
      if (!hourly.value) return null
      const ats = venues.value.flatMap((venue) => hoursOf(venue)?.at ?? [])
      return ats.length > 0 ? new Date(Math.min(...ats)) : null
    }),
    /** Why there are no hourly bars. */
    hoursError: computed(() =>
      noHours.value && !hours.isFetching.value
        ? (venues.value.map(hoursFailure).find((reason) => reason !== undefined) ??
          hours.error.value)
        : null,
    ),
    awaitingIndustries,
    /** What is told of companies: on its way, and what did not come. */
    companiesLoading: companies.loading,
    companiesFailed: companies.failed,
    companiesLatest: companies.latest,
    /** The market's reports by stock: how far they are, and what it takes to have them. */
    sheets,
    /** The closes of this day are there, while a report a condition takes is not out yet. */
    awaitingSheets: computed(() =>
      sheets.notOut.value &&
      closedOn.value !== null &&
      date.value !== null &&
      date.value < closedOn.value
        ? closedOn.value
        : null,
    ),
    /** What the counts of conditions may still wait for: made anew once there is more. */
    awaited: computed(() => [companies.loading.value, sheets.changed.value]),
    /** A condition takes some that is on its way: until then nothing is known to meet it. */
    awaitingData: computed(
      () =>
        [...companyDatasetsOf(conditions.value)].some((one) => companies.loading.value.has(one)) ||
        [...sheetDaysOf(conditions.value).keys()].some((one) => sheets.loading.value.has(one)),
    ),
    /** Every industry of the exchanges asked about, found in or not; empty until known. */
    industryNames: computed<ReadonlySet<string>>(
      () =>
        new Set(
          [...(industries.value ?? [])].flatMap(([id, name]) =>
            name && venues.value.some((venue) => venue === venueOf(id)) ? [name] : [],
          ),
        ),
    ),
    /** Why industries cannot be picked. */
    industriesError,
    retry: () => {
      for (const { fill } of active.value) if (fill.isError.value) void fill.refetch()
      for (const one of stored.value) if (one.isError) void one.refetch()
      if (!hours.isFetching.value && (hours.isError.value || venues.value.some(hoursFailure)))
        void hours.refetch()
      retryIndustries()
      companies.retry()
      sheets.retry()
    },
  }
}

const charted = new WeakMap<
  ReadonlyMap<string, StockHistory>,
  { key: string; charts: ReadonlyMap<InstrumentId, Chart> }
>()
/**
 * Kept with the closes they are made of, and let go with them: 選股 is gone while a stock is open,
 * and coming back is not to wait for the whole market's charts again. Only the last asked for.
 */
function chartsKept(
  venue: ListingVenue,
  stocks: ReadonlyMap<string, StockHistory>,
  day: string,
  period: 'd' | 'w',
): ReadonlyMap<InstrumentId, Chart> {
  const key = `${day} ${period}`
  const known = charted.get(stocks)
  if (known?.key === key) return known.charts
  const charts = new Map(byId(venue, chartsOn(stocks, day, period)))
  charted.set(stocks, { key, charts })
  return charts
}

const counted = new WeakMap<ReadonlyMap<string, StockHistory>, Map<string, number | undefined>>()
/** `undefined` where none of them could be told. Kept with the closes it was counted in: a page of conditions shows dozens, and one changes. */
function countedAlone(
  stocks: ReadonlyMap<string, StockHistory>,
  day: string,
  condition: Condition,
): number | undefined {
  const known = counted.get(stocks) ?? new Map<string, number | undefined>()
  counted.set(stocks, known)
  const key = JSON.stringify([day, condition])
  if (!known.has(key)) {
    const { alone, unknown } = screenAll(stocks, day, [condition])
    known.set(key, unknown.length === stocks.size ? undefined : alone[0])
  }
  return known.get(key)
}

/** The saved days, or while the first download runs its most traded stocks, if that is more. */
async function loadStocks(
  venue: ListingVenue,
  count: number,
  holidays: ReadonlySet<string>,
): Promise<Awaited<ReturnType<typeof loadMarketDays>>> {
  const from = { venue, count, store: marketDaysDb, holidays }
  const saved = await loadMarketDays(from)
  if (saved.days.length >= count * ENOUGH) return saved
  // On the first visit the adjustments come long after the closes: better something, and say so.
  const all = await loadMarketDays({ ...from, unadjusted: true })
  const preview = (seedPreview.value?.[venue] ?? []).slice(-count)
  if (preview.length <= all.days.length) return all
  const record = await marketDaysDb.adjustments(venue)
  const [first, last] = [preview[0]!.date, preview.at(-1)!.date]
  return {
    days: preview,
    adjustments: record?.events ?? [],
    adjusted: record !== null && record.from <= first && record.to >= last,
  }
}

/** Counted a frame's worth at a time: all patterns of the whole market take some 400 ms. */
function usePatternCounts(
  charts: readonly { readonly value: ReadonlyMap<InstrumentId, Chart> | null }[],
  options: { readonly value: { strictness: Strictness; lengths: readonly number[] } },
  counts: (id: InstrumentId) => boolean,
) {
  const found = shallowRef<ReadonlyMap<InstrumentId, readonly string[]> | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined
  watch(
    [() => charts.map(({ value }) => value), () => options.value] as const,
    ([all, how]) => {
      clearTimeout(timer)
      const waiting = all.flatMap((of) => [...(of ?? [])])
      if (waiting.length === 0) {
        found.value = null
        return
      }
      const patterns = new Map<InstrumentId, readonly string[]>()
      const go = () => {
        for (const [id, chart] of waiting.splice(0, COUNTED_AT_ONCE)) {
          patterns.set(id, patternsIn(chart, how))
        }
        if (waiting.length > 0) timer = setTimeout(go)
        else found.value = patterns
      }
      timer = setTimeout(go)
    },
    { immediate: true },
  )
  onScopeDispose(() => clearTimeout(timer))
  return computed<ReadonlyMap<string, number> | null>(() => {
    if (!found.value) return null
    const totals = new Map(PATTERNS.map(({ id }) => [id, 0]))
    for (const [id, patterns] of found.value) {
      if (!counts(id)) continue
      for (const pattern of patterns) totals.set(pattern, totals.get(pattern)! + 1)
    }
    return totals
  })
}

export interface FillingVenue {
  venue: ListingVenue
  progress: { saved: number; count: number } | null
}
