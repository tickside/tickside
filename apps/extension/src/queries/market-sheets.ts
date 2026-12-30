import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'

import {
  datasetsOf,
  daysNeeded,
  type Condition,
} from '@tickside/core/compute/stock-features/condition'
import type { DatasetId, StockHistory } from '@tickside/core/compute/stock-features/history'
import { sheetSeries } from '@tickside/core/compute/stock-features/sheets'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { HolidayCalendar } from '@tickside/core/domain/market'
import { LISTING_VENUES, type ListingVenue, type MarketDay } from '@tickside/core/domain/market-day'
import { SHEET_IDS, type SheetId } from '@tickside/core/domain/market-sheet'
import { fillMarketSheets, sheetsDue } from '@tickside/core/services/market-sheets'
import { takeTurn } from '@/platform/exclusive'
import { marketSheetsDb } from '@/platform/market-sheets-db'

import { FILLING_REFRESH_MS, SECONDS_PER_DAY } from './market-days'

/**
 * Fetched without asking up to so many days of a sheet, some 15 seconds; more are said to take long
 * and wait for a yes (owner, 2026-12-28: docs/plans/screening.md).
 */
export const UNASKED_SHEETS = 6
/** The newest day may come out any time now, or be corrected: `sheetsDue` says whether to ask. */
const LOOK_AGAIN_MS = 10 * 60_000
const FAILED_RETRY_MS = 2 * 60_000

export const isSheet = (dataset: DatasetId): dataset is SheetId =>
  (SHEET_IDS as readonly DatasetId[]).includes(dataset)

/** Those `conditions` read, and how many trading days of each. */
export function sheetDaysOf(conditions: readonly Condition[]): ReadonlyMap<SheetId, number> {
  const days = new Map<SheetId, number>()
  for (const condition of conditions) {
    for (const sheet of [...datasetsOf(condition)].filter(isSheet)) {
      days.set(sheet, Math.max(days.get(sheet) ?? 0, daysNeeded(condition, sheet)))
    }
  }
  return days
}

/** Agreed to wait for, for as long as this page lives: what has come is kept anyway. */
const agreed = shallowRef<ReadonlySet<SheetId>>(new Set())
/** By sheet, exchange and day, when the exchange last had nothing for it (epoch ms). */
const emptyAt = new Map<string, number>()

/** What came of asking for one sheet of one exchange. */
interface Filled {
  /** Days left out, as too many to fetch unasked. */
  waiting: number
  /** The exchange has nothing yet for the newest day. */
  notOut: boolean
}

export interface SheetProgress {
  sheet: SheetId
  /** Days there are of those needed, of the exchange with the fewest. */
  saved: number
  need: number
}

const NO_CONDITIONS: readonly Condition[] = []
/** All that was asked for came, and still a day between is missing. */
const GAP = new Error('the exchange has nothing for one of the days')

/**
 * The market's daily reports by stock (ADR 0027), as far back as the conditions in `wanted` take
 * them: fetched for what a list depends on and nothing else. `looked` reads what is saved already,
 * and asks nobody.
 *
 * All that is judged together is judged on one day, the latest that every report of every exchange
 * is there for: at most one trading day before the latest closes, as a sheet from longer ago says
 * nothing of now. Each has to reach back from that day, not from its own latest.
 */
export function useMarketSheets({
  wanted,
  looked = NO_CONDITIONS,
  among,
  closedOn,
  daysOf,
  areClosesComing,
  holidays,
}: {
  wanted: MaybeRefOrGetter<readonly Condition[]>
  looked?: MaybeRefOrGetter<readonly Condition[]>
  among: MaybeRefOrGetter<readonly ListingVenue[]>
  /** The latest day there are closes of, of every exchange asked. */
  closedOn: MaybeRefOrGetter<string | null>
  /** An exchange's trading days there are closes of, oldest first. */
  daysOf: (venue: ListingVenue) => readonly MarketDay[] | undefined
  /** Whether more of them are on their way. */
  areClosesComing: (venue: ListingVenue) => boolean
  holidays: MaybeRefOrGetter<HolidayCalendar>
}) {
  const client = useQueryClient()
  const needs = computed(() => sheetDaysOf(toValue(wanted)))
  /** Of those conditions alone that take few enough days to fetch unasked. */
  const shortNeeds = computed(() =>
    sheetDaysOf(
      toValue(wanted).filter((one) =>
        [...sheetDaysOf([one]).values()].every((days) => days <= UNASKED_SHEETS),
      ),
    ),
  )
  const looks = computed(() => sheetDaysOf(toValue(looked)))

  const stored = LISTING_VENUES.flatMap((venue) =>
    SHEET_IDS.map((sheet) => {
      const isAsked = computed(() => toValue(among).includes(venue))
      const need = computed(() => (isAsked.value && needs.value.get(sheet)) || 0)
      const days = computed(() => {
        const last = toValue(closedOn)
        return last === null ? [] : (daysOf(venue) ?? []).filter(({ date }) => date <= last)
      })
      /** Newest first. */
      const dates = computed(() => days.value.map(({ date }) => date).toReversed())
      /** One more than needed: the day judged may be the one before the newest. */
      const reach = computed(() => {
        const most = isAsked.value ? Math.max(need.value, looks.value.get(sheet) ?? 0) : 0
        return most === 0 ? 0 : most + 1
      })
      const range = computed(() => dates.value.slice(0, reach.value))
      const rawKey = ['market-sheets', sheet, venue] as const
      const isFilling = shallowRef(false)
      const raw = useQuery({
        queryKey: computed(() => [...rawKey, range.value.at(-1), range.value[0]] as const),
        queryFn: () => marketSheetsDb.sheets(sheet, venue, range.value.at(-1)!, range.value[0]!),
        enabled: computed(() => range.value.length > 0),
        shallow: true,
        staleTime: Infinity,
        // Another page may be the one that saves them.
        refetchInterval: computed(() => (isFilling.value ? FILLING_REFRESH_MS : (false as const))),
        networkMode: 'always' as const,
        structuralSharing: false,
        placeholderData: keepPreviousData,
        gcTime: 60_000,
      })
      const series = computed(() => {
        const sheets = raw.data.value
        return sheets && reach.value > 0
          ? sheetSeries(sheet, sheets, days.value.slice(-reach.value))
          : null
      })
      const saved = computed(() => new Set((raw.data.value ?? []).map(({ date }) => date)))
      const latest = computed(() => dates.value.slice(0, 2).find((date) => saved.value.has(date)))
      /** How many days there are without a gap, back from `day`. */
      const daysTo = (day: string) => {
        const back = dates.value.slice(Math.max(0, dates.value.indexOf(day)))
        const gap = back.findIndex((date) => !saved.value.has(date))
        return dates.value.includes(day) ? (gap < 0 ? back.length : gap) : 0
      }
      return { sheet, venue, isAsked, need, dates, rawKey, isFilling, raw, series, latest, daysTo }
    }),
  )
  const latestOf = (sheets: Iterable<SheetId>): string | null => {
    const ids = new Set(sheets)
    // One with nothing at all is missing, whatever the day.
    const lasts = stored.flatMap(({ sheet, isAsked, latest }) =>
      ids.has(sheet) && isAsked.value ? (latest.value ?? []) : [],
    )
    return lasts.toSorted()[0] ?? null
  }
  const judgedOn = computed(() => latestOf(needs.value.keys()) ?? toValue(closedOn))

  const parts = stored.map((part) => {
    const { sheet, venue, need, dates, rawKey, isFilling, raw } = part
    /** Of those to have, up to the newest: how many come before the day judged. */
    const ahead = computed(() => Math.max(0, dates.value.indexOf(judgedOn.value ?? '')))
    const count = computed(() => (need.value === 0 ? 0 : ahead.value + need.value))
    // The closes come in by and by on a first visit, and which days there are is told by them.
    const enabled = computed(() => count.value > 0 && dates.value.length >= count.value)
    const fill = useQuery({
      queryKey: computed(
        () =>
          [
            'market-sheets-fill',
            sheet,
            venue,
            dates.value[0],
            count.value,
            shortNeeds.value.get(sheet) ?? 0,
            agreed.value.has(sheet),
          ] as const,
      ),
      queryFn: async ({ signal }): Promise<Filled> => {
        const all = dates.value.slice(0, count.value)
        const unasked = shortNeeds.value.get(sheet)
        const few = unasked === undefined ? [] : all.slice(0, ahead.value + unasked)
        const newest = all[0]!
        const key = `${sheet} ${venue} ${newest}`
        try {
          // The popup and the side panel take turns, and the second finds what the first saved.
          return await takeTurn(
            `market-sheets:${venue}`,
            { signal, onHandover: () => {} },
            async () => {
              const dueOf = async (of: readonly string[]) =>
                sheetsDue(sheet, of, await marketSheetsDb.dates(sheet, venue), {
                  holidays: toValue(holidays),
                  asked: emptyAt.get(key),
                })
              const get = async (of: readonly string[]) => {
                const { empty } = await fillMarketSheets({
                  sheet,
                  venue,
                  dates: of,
                  store: marketSheetsDb,
                  signal,
                  onSaved: () => {
                    void client.invalidateQueries({ queryKey: rawKey })
                  },
                })
                if (empty.includes(newest)) emptyAt.set(key, Date.now())
              }
              const due = await dueOf(all)
              const isLong = due.length > UNASKED_SHEETS && !agreed.value.has(sheet)
              // What takes no asking comes all the same: another condition may do with it.
              const now = isLong ? due.filter((date) => few.includes(date)) : due
              await get(now)
              const notOut =
                emptyAt.has(key) && !(await marketSheetsDb.dates(sheet, venue)).has(newest)
              if (notOut) {
                // Then all is judged on the day before, which takes one more at the other end.
                const days = (isLong ? unasked : need.value) ?? 0
                const older = dates.value.slice(0, days === 0 ? 0 : days + 1)
                await get((await dueOf(older)).filter((date) => date !== newest))
              }
              return { waiting: due.length - now.length, notOut }
            },
          )
        } finally {
          // Also what another page has saved while this one waited for its turn.
          void client.invalidateQueries({ queryKey: rawKey })
        }
      },
      enabled,
      // Cheap to look into: what is saved and final is not asked for again.
      staleTime: 0,
      refetchInterval: ({ state }) => (state.status === 'error' ? FAILED_RETRY_MS : LOOK_AGAIN_MS),
      structuralSharing: false,
    })
    watch(fill.isFetching, (now) => (isFilling.value = now), { immediate: true })
    const isShort = computed(
      () => judgedOn.value === null || part.daysTo(judgedOn.value) < need.value,
    )
    const isBehind = computed(() => part.latest.value !== dates.value[0])
    const isComing = computed(() =>
      enabled.value
        ? fill.isFetching.value || fill.isPending.value || raw.isFetching.value
        : areClosesComing(venue),
    )
    const waiting = computed(() => fill.data.value?.waiting ?? 0)
    const error = computed(() => {
      if (isComing.value || !enabled.value) return null
      if (fill.isError.value) return fill.error.value
      return isShort.value && waiting.value === 0 ? GAP : null
    })
    return { ...part, fill, isShort, isBehind, isComing, waiting, error }
  })
  type Part = (typeof parts)[number]
  const used = computed(() => parts.filter(({ need }) => need.value > 0))
  const those = (which: (part: Part) => boolean) =>
    computed<ReadonlySet<SheetId>>(
      () => new Set(used.value.filter(which).map(({ sheet }) => sheet)),
    )
  const missing = (part: Part) => part.isShort.value || part.isBehind.value
  /** Too few days yet to judge by, and more on their way. */
  const loading = those(({ isShort, isComing }) => isShort.value && isComing.value)
  /** Not fetched for how long it takes, until `agree`. */
  const offered = those(
    ({ isShort, isComing, waiting }) => isShort.value && !isComing.value && waiting.value > 0,
  )
  return {
    /** What the sheets of one exchange tell of a stock. */
    readers: (venue: ListingVenue): ((id: InstrumentId) => StockHistory)[] =>
      parts.flatMap(({ venue: own, series }) => {
        const all = own === venue ? series.value : null
        return all && all.size > 0
          ? [(id: InstrumentId) => all.get(id.slice(id.indexOf(':') + 1)) ?? {}]
          : []
      }),
    /** The latest day all of `sheets` are there for, of the exchanges asked; `null` without one. */
    latestOf,
    /**
     * Whether there are the days `condition` takes, back from `day`. Without them a run would end
     * where they do, and pass for a short one: such a condition is not known, rather than not met.
     */
    reaches: (condition: Condition, venue: ListingVenue, day: string): boolean =>
      [...sheetDaysOf([condition])].every(([sheet, days]) =>
        parts.some((one) => one.venue === venue && one.sheet === sheet && one.daysTo(day) >= days),
      ),
    /** How many days there are of `sheet`, of the exchange with the fewest. */
    daysOf: (sheet: SheetId): number => {
      const day = latestOf([sheet])
      const own = parts.filter((one) => one.sheet === sheet && one.isAsked.value)
      return day === null ? 0 : Math.min(...own.map(({ daysTo }) => daysTo(day)))
    },
    loading,
    offered,
    /** Too few days to judge by, and they did not come. */
    failed: those(({ isShort, error }) => isShort.value && error.value !== null),
    /** The newest day did not come; those before it do meanwhile. */
    stale: those(({ isShort, isBehind, error }) => {
      return !isShort.value && isBehind.value && error.value !== null
    }),
    /** Anything on its way that will change what is found. */
    updating: computed(() => used.value.some((part) => missing(part) && part.isComing.value)),
    /** An exchange has said that it has nothing yet for the newest day. */
    notOut: computed(() =>
      used.value.some(({ isBehind, fill }) => isBehind.value && !!fill.data.value?.notOut),
    ),
    error: computed(() => used.value.find(({ error }) => error.value)?.error.value ?? null),
    /** How far those on their way are, counted up to the newest day. */
    progress: computed((): SheetProgress[] => {
      const coming = used.value.filter((part) => missing(part) && part.isComing.value)
      return [...Map.groupBy(coming, ({ sheet }) => sheet)].map(([sheet, own]) => ({
        sheet,
        saved: Math.min(
          ...own.map(({ need, dates, daysTo, isBehind }) => {
            const [newest = '', before = ''] = dates.value
            return isBehind.value
              ? Math.min(need.value - 1, daysTo(before))
              : Math.min(need.value, daysTo(newest))
          }),
        ),
        need: Math.max(...own.map(({ need }) => need.value)),
      }))
    }),
    /** Seconds those offered would take: the exchanges are asked at once, a sheet after another. */
    seconds: computed(() => {
      const of = LISTING_VENUES.map((venue) =>
        used.value
          .filter((part) => part.venue === venue && offered.value.has(part.sheet))
          .reduce((sum, { waiting }) => sum + waiting.value, 0),
      )
      return Math.max(...of) * SECONDS_PER_DAY
    }),
    /** Made anew whenever there is more to count by, or nothing more to wait for. */
    changed: computed(() => parts.map(({ raw, error }) => [raw.data.value, error.value])),
    agree: () => {
      agreed.value = new Set([...agreed.value, ...offered.value])
    },
    retry: () => {
      for (const { fill } of used.value) if (fill.isError.value) void fill.refetch()
    },
  }
}
