import { useQueries, useQueryClient, type QueryClient } from '@tanstack/vue-query'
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

import type { Bars } from '@tickside/core/compute/patterns/bars'
import { optionsOf, PATTERNS } from '@tickside/core/compute/patterns/patterns'
import { finderOf, patternsIn, type Shape } from '@tickside/core/compute/patterns/search'
import type { StageKind } from '@tickside/core/compute/patterns/stage'
import type { Strictness } from '@tickside/core/compute/patterns/trend-lines'
import { dailyCharts, hourlyCharts, type Charts } from '@tickside/core/compute/screening/charts'
import { judgedDay, sharedDay } from '@tickside/core/compute/screening/days'
import {
  bonusesOf,
  countAlone,
  informed,
  judge,
  type Judged,
  type Stocks,
} from '@tickside/core/compute/screening/judge'
import { afterNarrowing, countByStock, narrowed } from '@tickside/core/compute/screening/narrow'
import {
  isByStock,
  readsHolderTable,
  screenDaysOf,
  sheetDaysOf,
  stockDatasetsOf,
  type ScreenPeriod,
} from '@tickside/core/compute/screening/needs'
import {
  industryFilter,
  matchesIn,
  screeningOf,
  type ScreenedVenue,
} from '@tickside/core/compute/screening/result'
import {
  companyDatasetsOf,
  type CompanyDataset,
} from '@tickside/core/compute/stock-features/companies'
import { daysNeeded, type Condition } from '@tickside/core/compute/stock-features/condition'
import { marketHistories, pricesOf } from '@tickside/core/compute/stock-features/screen'
import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import {
  LISTING_VENUES,
  type ListingVenue,
  type MarketDay,
  type PriceAdjustment,
} from '@tickside/core/domain/market-day'
import type { RankingMarket } from '@tickside/core/domain/ranking'
import { brokersDay } from '@tickside/core/services/chips-by-stock'
import { loadMarketDays } from '@tickside/core/services/market-days'
import type { MarketFetchProgress } from '@tickside/core/services/market-seed'
import { marketDaysDb } from '@/platform/market-days-db'

import { useCompanies } from './companies'
import { useIndustries } from './company-months'
import { useHolderTable } from './holder-table'
import { useExDates } from './exchange-tables'
import {
  FILLING_REFRESH_MS,
  HistoryUnavailableError,
  madeOfMarketDays,
  SECONDS_PER_DAY,
  useMarketDaysFill,
} from './market-days'
import { useMarketHours } from './market-hours'
import { seedPreview, seedProgress } from './market-seed'
import { useMarketSheets } from './market-sheets'
import { useStockRows } from './stock-rows'

/** With this share of the days asked for, those still to come can wait for their adjustments. */
const ENOUGH = 0.9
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

interface VenueStocks {
  /** The latest days kept, oldest first. */
  days: MarketDay[]
  /** By code, adjusted by what is known. */
  stocks: Stocks
  adjustments: readonly PriceAdjustment[]
  /** Whether that is all of it. */
  adjusted: boolean
}

const NO_BONUSES: readonly Condition[] = []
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
  /** What the list depends on, as against what is only shown. */
  const depended = computed(() => [...conditions.value, ...bonuses.value])
  const count = computed(() => screenDaysOf(period.value, depended.value))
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
  /** Of these a stock at a time is asked about, after all the others (`narrow.ts`). */
  const byStock = computed(() => conditions.value.filter(isByStock))
  const others = computed(() => conditions.value.filter((one) => !isByStock(one)))
  const stockDatasets = computed(() => new Set(depended.value.flatMap(stockDatasetsOf)))
  const clock = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
  /** 主力 comes out hours after the closes, a stock at a time: judged once it is out for all. */
  const toldBy = computed(() => brokersDay(clock.value, fills[0]!.holidays.value))
  const lastDays = (until?: string) =>
    sharedDay(
      loaded.flatMap(({ value }) => {
        const last = value?.days.findLast(({ date: own }) => until === undefined || own <= until)
        return last ? [last.date] : []
      }),
    )
  /** The latest day there are closes of. One exchange may be a day ahead: both go by the same. */
  const lastClosed = computed(() => lastDays())
  /** The latest of those that can be judged. */
  const closedOn = computed(() =>
    stockDatasets.value.has('brokers') ? lastDays(toldBy.value) : lastClosed.value,
  )
  /** The market's reports by stock: fetched for what the list depends on alone. */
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
  /** Whether there are the days that a condition takes, back from `day`. */
  const isTold = (venue: ListingVenue, day: string) => (condition: Condition) =>
    sheets.reaches(condition, venue, day)
  const date = computed(() => judgedDay(closedOn.value, sheets.latestOf(sheetDays.value.keys())))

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
  const hours = useMarketHours(venues, {
    wanted: hourly,
    // After the daily closes, which the first visit fetches from the same source.
    ready: computed(() => date.value !== null && (!seedProgress.value || onlyRetrying.value)),
    holidays: fills[0]!.holidays,
  })
  const exDates = useExDates(hourly)

  /** By exchange, what the shape is looked for in. */
  const charts = LISTING_VENUES.map((venue, i) =>
    computed((): Charts | null => {
      const [data, day] = [loaded[i]!.value, date.value]
      if (!data || day === null) return null
      if (!hourly.value) {
        return chartsKept(venue, data.stocks, day, period.value === 'w' ? 'w' : 'd')
      }
      const own = hours.of(venue)
      const { adjustments } = data
      return own ? hourlyCharts(own, { day, adjustments, exDates: exDates.value }) : null
    }),
  )

  /** Datasets of companies: that the list depends on, and those looked at besides. */
  const wished = computed(() => companyDatasetsOf(depended.value))
  const companies = useCompanies(
    computed(() => new Set([...wished.value, ...companyDatasetsOf(toValue(wish).looking ?? [])])),
    venues,
  )
  const holderTable = useHolderTable(() => depended.value.some(readsHolderTable))
  /** `stocks` of one exchange with what `datasets` tell of them, as far as that is in. */
  const informedBy = (
    i: number,
    stocks: Stocks,
    day: string,
    datasets: Iterable<CompanyDataset>,
    withSheets: boolean,
  ) => {
    const { venue, readers } = companies.venues[i]!
    return informed(venue, stocks, day, [
      ...[...datasets].flatMap((one) => readers[one].value ?? []),
      ...(withSheets ? sheets.readers(venue) : []),
      ...(holderTable.reader.value ? [holderTable.reader.value] : []),
    ])
  }

  /** By all but what is only known a stock at a time. */
  const judged = LISTING_VENUES.map((venue, i) =>
    computed(() => {
      const [data, day] = [loaded[i]!.value, date.value]
      if (!data || day === null || hours.isMissing(venue)) return null
      const stocks = informedBy(i, data.stocks, day, wished.value, sheetDays.value.size > 0)
      const asked = { day, conditions: others.value, isTold: isTold(venue, day) }
      return judge(venue, { ...data, stocks }, asked)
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
      return { ...data, stocks: informedBy(i, data.stocks, data.day, more, sheetsToo) }
    }),
  )

  const finder = computed(() => (shape.value ? finderOf(shape.value, options.value) : null))
  /** Every stock in the shape, whatever its conditions: those change more often. */
  const shaped = computed(
    () =>
      finder.value &&
      matchesIn(
        charts.map(({ value }) => value),
        finder.value,
        except.value,
      ),
  )

  /** Whether what they read of the whole market is on its way, but for the closes. */
  const isAwaited = (of: readonly Condition[]) =>
    [...companyDatasetsOf(of)].some((one) => companies.loading.value.has(one)) ||
    [...sheetDaysOf(of).keys()].some((one) => sheets.loading.value.has(one)) ||
    (holderTable.loading.value && of.some(readsHolderTable))

  const { industries, error: industriesError, retry: retryIndustries } = useIndustries()
  /** Some are picked, but which stocks are in them is still to come: all are listed meanwhile. */
  const awaitingIndustries = computed(
    () => within.value.length > 0 && !industries.value && !industriesError.value,
  )
  const inIndustry = computed(() => industryFilter(within.value, industries.value))

  const screened = (
    of: readonly { readonly value: Judged | null }[],
    given: number,
    met: readonly { readonly value: ScreenedVenue['bonuses'] }[] = [],
  ) =>
    screeningOf(
      LISTING_VENUES.map((venue, i) => ({
        venue,
        judged: of[i]!.value,
        charts: charts[i]!.value,
        bonuses: met[i]?.value ?? null,
      })),
      {
        date: date.value,
        conditions: given,
        shape: shape.value,
        options: options.value,
        matches: shaped.value,
        stage: stage.value,
        except: except.value,
        within: within.value,
        industries: industries.value,
      },
    )
  /** What the list comes down to before anything is asked of one stock at a time. */
  const before = computed(() =>
    stockDatasets.value.size > 0 ? screened(judged, others.value.length) : null,
  )
  /** What the other conditions read is in: only then is it known which stocks to ask about. */
  const othersKnown = computed(
    () =>
      date.value !== null &&
      seedProgress.value === null &&
      LISTING_VENUES.every((venue, i) => {
        const days = loaded[i]!.value?.days.length ?? 0
        return !venues.value.includes(venue) || days >= count.value * ENOUGH || !isToCome(venue)
      }) &&
      !awaitingIndustries.value &&
      !hours.awaiting.value &&
      !isAwaited(others.value),
  )
  const candidates = computed<InstrumentId[] | null>((known) => {
    if (!before.value) return []
    if (!othersKnown.value) return null
    const ids = before.value.closest ? [] : before.value.rows.map(({ id }) => id)
    // The same while they are the same, as each time more is known of them.
    return known?.length === ids.length && ids.every((id, i) => id === known[i]) ? known : ids
  })
  const rows = useStockRows({
    wanted: stockDatasets,
    looked: computed(() => new Set((toValue(wish).looking ?? []).flatMap(stockDatasetsOf))),
    candidates,
    day: date,
  })
  const found = judged.map((one) =>
    computed(() =>
      one.value && stockDatasets.value.size > 0
        ? narrowed(one.value, conditions.value, rows.known.value)
        : one.value,
    ),
  )

  /** Of those that meet the conditions, which bonuses each meets too; apart, as they keep none out. */
  const extras = found.map((one, i) =>
    computed(() =>
      one.value && bonuses.value.length > 0
        ? bonusesOf(one.value, bonuses.value, isTold(LISTING_VENUES[i]!, one.value.day))
        : null,
    ),
  )

  const result = computed(() => {
    const own = screened(found, conditions.value.length, extras)
    return before.value && byStock.value.length > 0
      ? afterNarrowing(before.value, own, conditions.value)
      : own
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
  /** Of a condition by stock: only once every stock there is has been asked about. */
  function countOfAsked(condition: Condition): number | null {
    const datasets = stockDatasetsOf(condition)
    const counts = judged.flatMap(({ value }) =>
      value ? [countByStock(value, condition, rows.known.value, datasets)] : [],
    )
    if (counts.length === 0 || counts.includes(undefined)) return null
    return counts.reduce<number>((sum, one) => sum + one!, 0)
  }
  /**
   * How many stocks meet `condition` by itself, picked or not, so that one can tell before picking
   * it; `null` where there are not the days it takes, `undefined` while an exchange or what is told
   * of its companies is to come, or did not.
   */
  function countOf(condition: Condition): number | null | undefined {
    if (isByStock(condition)) return countOfAsked(condition)
    if (readsHolderTable(condition) && !holderTable.reader.value) {
      return holderTable.loading.value || holderTable.failed.value ? undefined : null
    }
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
      const day = judgedDay(value.day, told)!
      if (!sheets.reaches(condition, LISTING_VENUES[i]!, day)) {
        return [...reports.keys()].some((one) => sheets.failed.value.has(one)) ? undefined : null
      }
      const own = countedAlone(value.stocks, day, condition)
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
      () => (onlyRetrying.value ? null : seedProgress.value) ?? hours.progress.value,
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
        !hours.awaiting.value &&
        !awaitingIndustries.value &&
        !sheets.updating.value &&
        !holderTable.loading.value &&
        rows.loading.value.size === 0 &&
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
        const reason = hours.areNone.value ? undefined : hours.failureOf(of.venue)
        if (reason === undefined) return []
        const [old, retrying] = [hours.of(of.venue), hours.isFetching.value]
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
    hoursAt: hours.at,
    /** Why there are no hourly bars. */
    hoursError: hours.error,
    awaitingIndustries,
    /** What is told of companies: on its way, and what did not come. */
    companiesLoading: companies.loading,
    companiesFailed: companies.failed,
    companiesLatest: companies.latest,
    /** The market's reports by stock: how far they are, and what it takes to have them. */
    sheets,
    /** The closes of this day are there, while a report a condition takes is not out yet. */
    awaitingSheets: computed(() =>
      (sheets.notOut.value || closedOn.value !== lastClosed.value) &&
      lastClosed.value !== null &&
      date.value !== null &&
      date.value < lastClosed.value
        ? lastClosed.value
        : null,
    ),
    /** What the counts of conditions may still wait for: made anew once there is more. */
    awaited: computed(() => [
      companies.loading.value,
      sheets.changed.value,
      holderTable.reader.value,
      holderTable.failed.value,
      rows.loading.value.size,
    ]),
    /** A condition takes some that is on its way: until then nothing is known to meet it. */
    awaitingData: computed(() => isAwaited(conditions.value)),
    /** What is asked for a stock at a time, of those that meet the other conditions. */
    rows,
    /** What the large holders have of every stock. */
    holderTable,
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
      hours.retry()
      retryIndustries()
      companies.retry()
      sheets.retry()
      holderTable.retry()
      rows.retry()
    },
  }
}

const charted = new WeakMap<Stocks, { key: string; charts: Charts }>()
/**
 * Kept with the closes they are made of, and let go with them: 選股 is gone while a stock is open,
 * and coming back is not to wait for the whole market's charts again. Only the last asked for.
 */
function chartsKept(venue: ListingVenue, stocks: Stocks, day: string, period: 'd' | 'w'): Charts {
  const key = `${day} ${period}`
  const known = charted.get(stocks)
  if (known?.key === key) return known.charts
  const charts = dailyCharts(venue, stocks, day, period)
  charted.set(stocks, { key, charts })
  return charts
}

const counted = new WeakMap<Stocks, Map<string, number | undefined>>()
/** Kept with the closes it was counted in: a page of conditions shows dozens, and one changes. */
function countedAlone(stocks: Stocks, day: string, condition: Condition): number | undefined {
  const known = counted.get(stocks) ?? new Map<string, number | undefined>()
  counted.set(stocks, known)
  const key = JSON.stringify([day, condition])
  // `countOf` has seen to it that there are the days.
  const asked = { day, condition, isTold: () => true }
  if (!known.has(key)) known.set(key, countAlone(stocks, asked))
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
  charts: readonly { readonly value: Charts | null }[],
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
