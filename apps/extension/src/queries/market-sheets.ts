import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, shallowRef, toValue, type MaybeRefOrGetter } from 'vue'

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

import { SECONDS_PER_DAY } from './market-days'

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

/** What there is of one sheet of one exchange. */
interface Filled {
  /** Too many to fetch unasked: none was. */
  waiting: number
}

export interface SheetProgress {
  sheet: SheetId
  /** Days there are of those needed, of the exchange with the fewest. */
  saved: number
  need: number
}

const NO_DAYS: readonly MarketDay[] = []

/**
 * The market's daily reports by stock (ADR 0027), as far back as `wanted` takes them: fetched for
 * what a list depends on and nothing else. `looked` reads what is saved already, and asks nobody.
 */
export function useMarketSheets(
  wanted: MaybeRefOrGetter<ReadonlyMap<SheetId, number>>,
  looked: MaybeRefOrGetter<ReadonlyMap<SheetId, number>>,
  among: MaybeRefOrGetter<readonly ListingVenue[]>,
  /** An exchange's trading days there are closes of, oldest first. */
  daysOf: (venue: ListingVenue) => readonly MarketDay[] | undefined,
  holidays: MaybeRefOrGetter<HolidayCalendar>,
) {
  const client = useQueryClient()
  const parts = LISTING_VENUES.flatMap((venue) =>
    SHEET_IDS.map((sheet) => {
      const isAsked = computed(() => toValue(among).includes(venue))
      const need = computed(() => (isAsked.value && toValue(wanted).get(sheet)) || 0)
      const reach = computed(() =>
        isAsked.value ? Math.max(need.value, toValue(looked).get(sheet) ?? 0) : 0,
      )
      /** Newest first. One more than needed: the newest may not be out, and then it ends before. */
      const datesFor = (count: number) =>
        count === 0
          ? []
          : (daysOf(venue) ?? NO_DAYS)
              .slice(-count - 1)
              .map(({ date }) => date)
              .toReversed()
      const dates = computed(() => datesFor(need.value))
      const range = computed(() => datesFor(reach.value))

      const rawKey = ['market-sheets', sheet, venue] as const
      const fill = useQuery({
        queryKey: computed(
          () =>
            [
              'market-sheets-fill',
              sheet,
              venue,
              ...dates.value.slice(0, 1),
              need.value,
              agreed.value.has(sheet),
            ] as const,
        ),
        queryFn: ({ signal }): Promise<Filled> =>
          // The popup and the side panel take turns, and the second finds what the first saved.
          takeTurn(`market-sheets:${venue}`, { signal, onHandover: () => {} }, async () => {
            const [all, count] = [dates.value, need.value]
            const newest = all[0]
            if (newest === undefined) return { waiting: 0 }
            const key = `${sheet} ${venue} ${newest}`
            const due = async (of: readonly string[]) =>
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
            const first = await due(all.slice(0, count))
            if (first.length > UNASKED_SHEETS && !agreed.value.has(sheet)) {
              return { waiting: first.length }
            }
            await get(first)
            const saved = await marketSheetsDb.dates(sheet, venue)
            if (!saved.has(newest))
              await get(await due(all).then((of) => of.filter((one) => one !== newest)))
            return { waiting: 0 }
          }),
        // The closes come in by and by on a first visit, and which days there are is told by them.
        enabled: computed(() => need.value > 0 && dates.value.length > need.value),
        // Cheap to look into: what is saved and final is not asked for again.
        staleTime: 0,
        refetchInterval: ({ state }) =>
          state.status === 'error' ? FAILED_RETRY_MS : LOOK_AGAIN_MS,
        structuralSharing: false,
      })
      const raw = useQuery({
        queryKey: computed(() => [...rawKey, range.value.at(-1), range.value[0]] as const),
        queryFn: () => marketSheetsDb.sheets(sheet, venue, range.value.at(-1)!, range.value[0]!),
        enabled: computed(() => range.value.length > 0),
        shallow: true,
        staleTime: Infinity,
        networkMode: 'always' as const,
        structuralSharing: false,
        placeholderData: keepPreviousData,
        gcTime: 60_000,
      })
      const series = computed(() => {
        const [sheets, days] = [raw.data.value, daysOf(venue)]
        if (!sheets || !days || range.value.length === 0) return null
        return sheetSeries(sheet, sheets, days.slice(-range.value.length))
      })
      /** The trading days without a gap up to the last with a sheet, oldest first. */
      const known = computed(() => {
        const saved = new Set((raw.data.value ?? []).map(({ date }) => date))
        const all = range.value
        // A sheet from days ago says nothing of now: the last may be one day behind, no more.
        const start = all.slice(0, 2).findIndex((date) => saved.has(date))
        if (start < 0) return []
        const gap = all.findIndex((date, i) => i > start && !saved.has(date))
        return all.slice(start, gap < 0 ? undefined : gap).toReversed()
      })
      return { sheet, venue, need, fill, raw, series, known }
    }),
  )
  const used = computed(() => parts.filter(({ need }) => need.value > 0))
  const isShort = (part: (typeof parts)[number]) => part.known.value.length < part.need.value
  const those = (which: (part: (typeof parts)[number]) => boolean) =>
    computed<ReadonlySet<SheetId>>(
      () =>
        new Set(
          used.value.filter((part) => isShort(part) && which(part)).map(({ sheet }) => sheet),
        ),
    )
  /** Not fetched for how long it takes, until `agree`. */
  const offered = those(({ fill }) => (fill.data.value?.waiting ?? 0) > 0 && !fill.isFetching.value)
  const failed = those(({ fill }) => fill.isError.value && !fill.isFetching.value)
  const loading = those(
    ({ fill, raw }) => fill.isFetching.value || fill.isPending.value || raw.isFetching.value,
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
    latestOf: (sheets: Iterable<SheetId>): string | null => {
      const ids = new Set(sheets)
      const lasts = parts
        .filter(({ sheet, venue }) => ids.has(sheet) && toValue(among).includes(venue))
        .map(({ known }) => known.value.at(-1) ?? '')
      return lasts.toSorted()[0] || null
    },
    /** How many days there are of each of `sheets`, of the exchange with the fewest. */
    daysOf: (sheet: SheetId): number =>
      Math.min(
        ...parts
          .filter((part) => part.sheet === sheet && toValue(among).includes(part.venue))
          .map(({ known }) => known.value.length),
      ),
    loading,
    offered,
    failed,
    error: computed(
      () => used.value.find(({ fill }) => fill.isError.value)?.fill.error.value ?? null,
    ),
    /** How far those that are loading are. */
    progress: computed((): SheetProgress[] =>
      [...loading.value].map((sheet) => {
        const own = used.value.filter((part) => part.sheet === sheet)
        return {
          sheet,
          saved: Math.min(
            ...own.map(({ known, need }) => Math.min(known.value.length, need.value)),
          ),
          need: Math.max(...own.map(({ need }) => need.value)),
        }
      }),
    ),
    /** Seconds those offered would take: the exchanges are asked at once, a sheet after another. */
    seconds: computed(() => {
      const of = LISTING_VENUES.map((venue) =>
        used.value
          .filter((part) => part.venue === venue && offered.value.has(part.sheet))
          .reduce((sum, { fill }) => sum + (fill.data.value?.waiting ?? 0), 0),
      )
      return Math.max(...of) * SECONDS_PER_DAY
    }),
    agree: () => {
      agreed.value = new Set([...agreed.value, ...offered.value])
    },
    retry: () => {
      for (const { fill } of used.value) if (fill.isError.value) void fill.refetch()
    },
  }
}
