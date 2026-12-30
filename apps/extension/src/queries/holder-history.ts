import { useQueries, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useIntervalFn, useNow } from '@vueuse/core'
import {
  computed,
  onScopeDispose,
  ref,
  toValue,
  watch,
  watchEffect,
  type MaybeRefOrGetter,
} from 'vue'

import { holderConcentration, type HolderConcentration } from '@tickside/core/compute/chips'
import {
  createTdccQuerySession,
  type TdccQuerySession,
} from '@tickside/core/data/sources/tdcc/query'
import { HOLDER_STATS_FROM } from '@tickside/core/data/sources/yahoo/holder-stats'
import type { HolderWeek, ShareholderDistribution } from '@tickside/core/domain/chips'
import {
  instrumentId,
  parseInstrumentId,
  type InstrumentId,
} from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import {
  distributionCandidates,
  distributionEndAt,
  fetchDistributionWeek,
  fetchMajorHolderHistory,
  recheckEmptyWeeks,
} from '@tickside/core/services/shareholders'
import {
  hasHostAccess,
  onPermissionsChanged,
  requestHostAccess,
  TDCC_QUERY_ORIGINS,
} from '@/platform/permissions'
import { takeTurn } from '@/platform/exclusive'
import { loadWeek, saveWeek } from '@/platform/user-data/tdcc-weeks-storage'

import { holdersKey, type HoldersView } from './chips'
import { hasStockChips } from './chips-scope'
import { postCloseOptions, usePostClose, type PostCloseSource } from './post-close'

/**
 * The weekly history behind the 集保 sub-tab (docs/research/tdcc-history-frontier.md), in two
 * parts that cost very differently:
 *
 * - Major holders and holding ratios from Yahoo: two years per request, back to 2019-11. The first
 *   two years load with the sub-tab, older pages on request; both are kept on disk
 *   (`post-close.ts`).
 * - TDCC's full 15 levels from its query form: one week per request at one request per three
 *   seconds, about three years back. Behind an optional host permission (ADR 0014) and an explicit
 *   request per code; each week is one query, so rows fill in as TDCC answers and leaving the tab
 *   cancels what has not been sent. Weeks TDCC answered are stored for good
 *   (`tdcc-weeks-storage`).
 */

const DAY_MS = 86_400_000
const shift = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)
const mondayOf = (date: string) => {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay()
  return shift(date, -((weekday + 6) % 7))
}

// ---------------------------------------------------------------------------------------------
// Major holders (Yahoo)

/** Days one Yahoo page spans, as core's `fetchMajorHolderHistory` cuts them. */
const HOLDER_PAGE_DAYS = 730
/** A new week comes once a week, at a time never measured: checked at this pace. */
const HOLDER_CHECK_MS = 12 * 60 * 60_000

/**
 * The newest page, ending on the day it was fetched. One kept from days ago reaches further back
 * than today's would, so it overlaps the page before it rather than leaving a gap.
 */
const holderWeeks: PostCloseSource<HolderWeek[]> = {
  name: 'holder-weeks',
  shape: 1,
  fetch: async (_client, id, signal) => ({
    data: (await fetchMajorHolderHistory(id, { signal })).weeks,
  }),
  asOf: (weeks) => weeks[0]?.date ?? '',
  due: ({ asked }, now) => now.getTime() - asked >= HOLDER_CHECK_MS,
}

/** An older page, by its security and last day: past weeks do not change. */
const holderWeeksPast: PostCloseSource<HolderWeek[], `${InstrumentId}|${string}`> = {
  name: 'holder-weeks-past',
  shape: 1,
  fetch: async (_client, key, signal) => {
    const [id = '', to] = key.split('|')
    const { venue, code } = parseInstrumentId(id)
    return {
      data: (await fetchMajorHolderHistory(instrumentId(venue, code), { to, signal })).weeks,
    }
  },
  asOf: (weeks) => weeks[0]?.date ?? '',
  due: () => false,
}

export interface HolderPage {
  /** The page's last day; the newest page ends today. */
  to: string
  live: boolean
}

const monthEnd = (date: string) =>
  new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0))
    .toISOString()
    .slice(0, 10)

/**
 * The first `count` pages back from `today`, newest first, so the pages are known without waiting
 * for one another. Each older one ends with the month the page before it begins in: cut by the day
 * it would be another page, not on disk, every day. What two of them share is joined. Stops at the
 * page that reaches Yahoo's first week.
 */
export function holderPages(today: string, count: number): HolderPage[] {
  const pages: HolderPage[] = []
  let to = today
  for (let i = 0; i < count; i++) {
    pages.push({ to, live: i === 0 })
    const from = shift(to, -(HOLDER_PAGE_DAYS - 1))
    if (from <= HOLDER_STATS_FROM) break
    to = monthEnd(shift(from, -1))
  }
  return pages
}

/** Whether `page` reaches Yahoo's first week, so nothing older exists. */
export const reachesHolderStart = (page: HolderPage) =>
  shift(page.to, -(HOLDER_PAGE_DAYS - 1)) <= HOLDER_STATS_FROM

/**
 * The weeks of the loaded pages, newest first, up to the first page not loaded yet: a page that
 * failed or is on its way must not leave a two-year hole that reads as continuous history.
 */
export function joinHolderPages(
  pages: readonly (readonly HolderWeek[] | undefined)[],
): HolderWeek[] {
  const weeks: HolderWeek[] = []
  const seen = new Set<string>()
  for (const page of pages) {
    if (page === undefined) break
    for (const week of page) {
      if (seen.has(week.date)) continue
      seen.add(week.date)
      weeks.push(week)
    }
  }
  return weeks
}

export type HolderMetric = 'majorRatio' | 'majorHolders' | 'foreignRatio' | 'directorRatio'

/**
 * The metrics the source has for this security at all: an ETF has no major holders and no
 * directors, so those rows and columns are left out rather than shown as a column of dashes.
 */
export function holderMetrics(weeks: readonly HolderWeek[]): HolderMetric[] {
  const all: HolderMetric[] = ['majorHolders', 'majorRatio', 'foreignRatio', 'directorRatio']
  return all.filter((m) => weeks.some((w) => w[m] !== null))
}

/** The oldest week that has `metric`, or `null`. */
export function firstWeekWith(weeks: readonly HolderWeek[], metric: HolderMetric): string | null {
  return weeks.findLast((w) => w[metric] !== null)?.date ?? null
}

export interface HolderHistoryView {
  /** Newest first. A week Yahoo skipped has `null` figures. */
  weeks: HolderWeek[]
  metrics: HolderMetric[]
  /** Pages still on their way. */
  loading: number
  /** The first failure among the pages not loaded, with nothing after it shown. */
  error: unknown
  /** The loaded pages reach Yahoo's first week. */
  atStart: boolean
}

export function useMajorHolderHistory(
  id: MaybeRefOrGetter<InstrumentId>,
  more: MaybeRefOrGetter<number>,
) {
  // The date moves on at midnight while a side panel stays open.
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
  const today = computed(() => taipeiDate(now.value))
  const pages = computed(() => holderPages(today.value, 1 + toValue(more)))
  const newest = usePostClose(
    holderWeeks,
    id,
    (weeks) => weeks,
    () => hasStockChips(toValue(id)),
  )
  const client = useQueryClient()
  const older = useQueries({
    queries: computed(() => {
      const instrument = toValue(id)
      return pages.value
        .slice(1)
        .map(({ to }) =>
          postCloseOptions(client, holderWeeksPast, `${instrument}|${to}`, () => undefined),
        )
    }),
  })
  const results = computed(() => [
    {
      data: newest.data.value,
      isError: newest.isError.value,
      error: newest.error.value,
      refetch: newest.refetch,
    },
    ...older.value.map(({ data, isError, error, refetch }) => ({
      data: data?.data,
      isError,
      error,
      refetch,
    })),
  ])
  const refetchFailed = () => {
    for (const result of results.value) if (result.isError) void result.refetch()
  }
  const history = computed<HolderHistoryView>(() => {
    const data = results.value.map((r) => r.data)
    const weeks = joinHolderPages(data)
    const firstMissing = data.findIndex((d) => d === undefined)
    const last = pages.value.at(-1)
    return {
      weeks,
      metrics: holderMetrics(weeks),
      loading: results.value.filter((r) => r.data === undefined && !r.isError).length,
      error: firstMissing < 0 ? null : (results.value[firstMissing]?.error ?? null),
      atStart: firstMissing < 0 && last !== undefined && reachesHolderStart(last),
    }
  })
  return { history, refetchFailed }
}

// ---------------------------------------------------------------------------------------------
// Full distribution (TDCC's query form)

/** Weeks in the first page: about 40 seconds at one request per three seconds. */
export const DISTRIBUTION_FIRST = 12
/** Weeks per further page: one more quarter. */
export const DISTRIBUTION_MORE = 13
/** TDCC's pace (`tdccQueryLimiter`), for the progress text. */
export const SECONDS_PER_WEEK = 3

/** The permission's own query, so every section reading it agrees and updates together. */
const ACCESS_KEY = ['permissions', 'tdcc-query'] as const

/** The host permission for TDCC's query form is missing (never granted, or revoked). */
export class TdccAccessError extends Error {
  constructor() {
    super('no host permission for www.tdcc.com.tw')
    this.name = 'TdccAccessError'
  }
}

// One session per page: its requests queue behind one another, each carrying the token the
// previous answer handed out.
let session: TdccQuerySession | undefined
const tdccSession = () => (session ??= createTdccQuerySession())
/**
 * The session generation each empty week was answered in, by `code:monday`: the end of the range
 * trusts an empty week only when the session that confirms it is the one that answered it.
 */
const emptyIn = new Map<string, number>()

// Weeks are asked one at a time, newest first, as the rows are listed. The session queues single
// requests, so without this an older week's Friday would go before a newer week's Thursday, and
// the end of TDCC's range would show only after every queued week had been asked. Across pages
// (popup and side panel share TDCC's cookie, so one spends the other's token) the turn is a Web
// Lock, and a page taking it over from another starts a new TDCC session.
let weekQueue: Promise<unknown> = Promise.resolve()
function oneWeekAtATime<T>(signal: AbortSignal, task: () => Promise<T>): Promise<T> {
  const run = weekQueue.then(() => {
    signal.throwIfAborted()
    return takeTurn(
      'tickside:tdcc-query',
      { signal, onHandover: () => tdccSession().reset() },
      task,
    )
  })
  weekQueue = run.catch(() => undefined)
  return run
}

/**
 * Whether the optional TDCC permission is granted, kept current when it is granted or revoked
 * from any page or from chrome://extensions. `request` must be called straight from a click.
 */
export function useTdccAccess() {
  const client = useQueryClient()
  const query = useQuery({
    queryKey: ACCESS_KEY,
    queryFn: () => hasHostAccess(TDCC_QUERY_ORIGINS),
    staleTime: 0,
  })
  onScopeDispose(
    onPermissionsChanged(() => void client.invalidateQueries({ queryKey: ACCESS_KEY })),
  )
  const request = async (): Promise<boolean> => {
    // No await before this call: the browser needs the click's user gesture.
    const granted = await requestHostAccess(TDCC_QUERY_ORIGINS)
    client.setQueryData(ACCESS_KEY, granted)
    return granted
  }
  return { granted: computed(() => query.data.value === true), known: query.isSuccess, request }
}

export interface DistributionWeek {
  /** The week's Monday: its identity whatever day TDCC dates it. */
  monday: string
  /** The day TDCC is asked for first (its listed date, or the Friday of an older week). */
  date: string
  candidates: string[]
}

/**
 * The first `count` weeks to ask TDCC for, newest first from the newest week it lists. A week
 * inside TDCC's list without a date of its own had no business day (Lunar New Year) and is
 * skipped, as core skips it.
 */
export function distributionWeeks(listed: readonly string[], count: number): DistributionWeek[] {
  const newest = listed[0]
  if (newest === undefined) return []
  const weeks: DistributionWeek[] = []
  for (let monday = mondayOf(newest); weeks.length < count; monday = shift(monday, -7)) {
    const candidates = distributionCandidates(listed, monday)
    if (candidates.length > 0) weeks.push({ monday, date: candidates[0]!, candidates })
  }
  return weeks
}

type RowState = 'pending' | 'ready' | 'empty' | 'error'

/**
 * Whether the newest empty week past TDCC's list has nothing answered after it yet: the weeks
 * still being asked decide whether TDCC's range ends there. Each such week costs up to five
 * requests (Friday back to Monday).
 */
export function probingEnd(
  rows: readonly { monday: string; state: RowState }[],
  oldestListed: string,
): boolean {
  const beyond = mondayOf(oldestListed)
  const last = rows.findLastIndex((r) => r.state === 'ready')
  return rows.slice(last + 1).some((r) => r.state === 'empty' && r.monday < beyond)
}

export interface DistributionRow {
  monday: string
  /** TDCC's data date once answered, else the day asked first. */
  date: string
  state: RowState
  distribution: ShareholderDistribution | null
  concentration: HolderConcentration | null
  /** The week before, when it is loaded and directly precedes this one. */
  previous: ShareholderDistribution | null
  error: unknown
}

/** Each row with the week before it, when that is the next loaded row and has figures. */
export function distributionRows(
  weeks: readonly DistributionWeek[],
  answers: readonly { data?: ShareholderDistribution | null; isError: boolean; error: unknown }[],
): DistributionRow[] {
  return weeks.map((week, i) => {
    const answer = answers[i]
    const distribution = answer?.data ?? null
    const older = answers[i + 1]?.data ?? null
    const state: RowState =
      answer?.data !== undefined
        ? distribution
          ? 'ready'
          : 'empty'
        : answer?.isError
          ? 'error'
          : 'pending'
    return {
      monday: week.monday,
      date: distribution?.date ?? week.date,
      state,
      distribution,
      concentration: distribution && holderConcentration(distribution),
      previous: distribution && older ? older : null,
      error: answer?.error ?? null,
    }
  })
}

/**
 * One week's query: a stored week, else the week already in the CSV slice the 集保 section
 * shows (the newest week costs nothing), else one question to TDCC (more for an older week whose
 * Friday was closed). The permission is checked first every time: it can be revoked any moment.
 * Exported for tests.
 */
export function distributionWeekOptions({
  id,
  week,
  listed,
  latest,
}: {
  id: InstrumentId
  week: DistributionWeek
  /** The weeks TDCC lists (the session's `dates`). */
  listed: readonly string[]
  /** The newest week from the CSV, when the 集保 section has it. */
  latest: () => ShareholderDistribution | null | undefined
}) {
  const code = parseInstrumentId(id).code
  return {
    queryKey: distributionWeekKey(code, week.monday),
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      const stored = await loadWeek(code, week.monday)
      if (stored) return stored
      const csv = latest()
      if (csv && week.candidates.includes(csv.date)) {
        await saveWeek(code, week.monday, csv)
        return csv
      }
      if (!(await hasHostAccess(TDCC_QUERY_ORIGINS))) throw new TdccAccessError()
      const found = await oneWeekAtATime(signal, () =>
        fetchDistributionWeek(id, tdccSession(), listed, week.monday, signal, (generation) =>
          emptyIn.set(`${code}:${week.monday}`, generation),
        ),
      )
      if (found) await saveWeek(code, week.monday, found)
      return found
    },
    // A week TDCC answered never changes. An empty answer may be a spent token: asked again on
    // the next visit (the query is dropped half an hour after the tab closes), never stored.
    staleTime: Infinity,
    // Weeks marked stale after an unconfirmed end wait for the next visit, not the network.
    refetchOnReconnect: false,
    gcTime: 30 * 60_000,
  }
}

const distributionWeekKey = (code: string, monday: string) => ['tdcc-week', code, monday] as const

type Emptiness = { monday: string; empty: boolean | undefined }
const emptiness = (rows: readonly DistributionRow[]): Emptiness[] =>
  rows.map((r) => ({
    monday: r.monday,
    empty: r.state === 'empty' ? true : r.state === 'ready' ? false : undefined,
  }))

export interface DistributionHistoryView {
  rows: DistributionRow[]
  /** Rows asked for but not answered yet. */
  pending: number
  /**
   * An empty week past TDCC's list is being followed up: the next week, or a known week asked
   * again, decides whether TDCC's range has ended (a dozen requests, about 35 seconds).
   */
  checkingEnd: boolean
  /** The rows reach the end of TDCC's range: nothing older to load. */
  atStart: boolean
  /** The oldest week TDCC answered, once {@link atStart}. */
  start: string | null
  /** Confirming the end of TDCC's range failed; offer `retryEnd`. */
  endError: unknown
  /** TDCC's week list could not be read. */
  listError: unknown
  listPending: boolean
  /** The permission went away while loading. */
  accessLost: boolean
}

/**
 * `count` weeks of the full distribution, newest first, while `enabled` (permission granted and
 * the user asked for this code). Stops asking once the end of TDCC's range shows, so a page past
 * the end does not queue a dozen requests for weeks that do not exist.
 */
export function useDistributionHistory(options: {
  id: MaybeRefOrGetter<InstrumentId>
  count: MaybeRefOrGetter<number>
  enabled: MaybeRefOrGetter<boolean>
}) {
  const client = useQueryClient()
  const listed = useQuery({
    queryKey: ['tdcc-query', 'dates'] as const,
    queryFn: async ({ signal }) => {
      if (!(await hasHostAccess(TDCC_QUERY_ORIGINS))) throw new TdccAccessError()
      // Opening a session sets a new token on the shared cookie: take the turn like a week.
      return oneWeekAtATime(signal, () => tdccSession().dates(signal))
    },
    enabled: computed(() => toValue(options.enabled)),
    staleTime: 6 * 60 * 60_000,
    gcTime: 30 * 60_000,
  })
  const weeks = computed(() =>
    listed.data.value ? distributionWeeks(listed.data.value, toValue(options.count)) : [],
  )
  // Where asking stops: core's end of TDCC's range (`distributionEndAt`). Weeks past it are not
  // asked (their queued requests are cancelled) while it is confirmed by `recheckEmptyWeeks`: an
  // expired or spent session answers nothing too.
  const end = ref<{ from: number; to: number } | null>(null)
  const confirmed = ref(false)
  /** The check of the current end failed (network, TDCC down); `retryEnd` asks again. */
  const endError = ref<unknown>(null)
  const attempt = ref(0)
  /** Ends checked and still standing, by code and weeks: not asked again on this page. */
  const rechecked = new Set<string>()
  let checking: AbortController | undefined
  onScopeDispose(() => checking?.abort())
  watch(
    () => toValue(options.id),
    () => {
      end.value = null
      confirmed.value = false
    },
  )
  const asked = computed(() =>
    end.value === null ? weeks.value : weeks.value.slice(0, end.value.to + 1),
  )
  const results = useQueries({
    queries: computed(() => {
      if (!toValue(options.enabled)) return []
      const id = toValue(options.id)
      const code = parseInstrumentId(id).code
      const listedWeeks = listed.data.value ?? []
      const latest = () => client.getQueryData<HoldersView | null>(holdersKey(code))?.distribution
      return asked.value.map((week) =>
        distributionWeekOptions({ id, week, listed: listedWeeks, latest }),
      )
    }),
  })
  const rows = computed(() => distributionRows(asked.value, results.value))
  watchEffect(() => {
    const list = listed.data.value
    const found = list ? distributionEndAt(emptiness(rows.value), list) : null
    if (found?.from !== end.value?.from || found?.to !== end.value?.to) {
      end.value = found
      confirmed.value = false
    }
  })
  watch([end, attempt], async ([at]) => {
    checking?.abort()
    endError.value = null
    const list = listed.data.value
    if (at === null || !list) return
    const id = toValue(options.id)
    const code = parseInstrumentId(id).code
    const run = rows.value.slice(at.from, at.to + 1).map((r) => r.monday)
    const key = `${code}:${run[0]}:${run.at(-1)}`
    if (rechecked.has(key)) {
      confirmed.value = true
      return
    }
    const known =
      rows.value.slice(0, at.from).findLast((r) => r.state === 'ready')?.date ?? list[0]!
    const controller = (checking = new AbortController())
    const { signal } = controller
    let answers: (ShareholderDistribution | null)[]
    try {
      answers = await oneWeekAtATime(signal, () =>
        recheckEmptyWeeks(id, tdccSession(), list, {
          known,
          mondays: run,
          // Every empty week was answered on this page (`emptyIn` outlives the cached weeks);
          // one somehow without a record is asked again rather than trusted.
          answeredIn: run.map((monday) => emptyIn.get(`${code}:${monday}`) ?? -1),
          signal,
        }),
      )
    } catch (error) {
      // Not confirmed, so the run's empty answers may be a dead session's: asked again when
      // the weeks are next shown (another code was opened, or the tab closed, meanwhile).
      for (const monday of run) {
        void client.invalidateQueries({
          queryKey: distributionWeekKey(code, monday),
          exact: true,
          refetchType: 'none',
        })
      }
      // Otherwise the end stays unconfirmed, with a retry, rather than taken as the end.
      if (!signal.aborted) endError.value = error
      return
    }
    // A week TDCC answered belongs to this code whatever is on screen now.
    for (const [i, answer] of answers.entries()) {
      if (!answer) continue
      client.setQueryData(distributionWeekKey(code, run[i]!), answer)
      void saveWeek(code, run[i]!, answer)
    }
    if (signal.aborted || end.value !== at || toValue(options.id) !== id) return
    // Still the same empty run: the range has really ended. Otherwise the rows moved on and
    // the end, if any, is found again.
    const now = emptiness(rows.value).map((r, i) =>
      i >= at.from && i <= at.to ? { ...r, empty: answers[i - at.from] === null } : r,
    )
    const again = distributionEndAt(now, list)
    if (again?.from === at.from && again.to === at.to) {
      rechecked.add(key)
      confirmed.value = true
    }
  })

  const retry = (monday: string) => {
    const code = parseInstrumentId(toValue(options.id)).code
    void client.refetchQueries({ queryKey: ['tdcc-week', code, monday] })
  }

  const history = computed<DistributionHistoryView>(() => {
    const all = rows.value
    const at = confirmed.value ? (end.value?.from ?? null) : null
    const shown = at === null ? all : all.slice(0, at)
    const oldest = listed.data.value?.at(-1)
    return {
      rows: shown,
      pending: shown.filter((r) => r.state === 'pending').length,
      checkingEnd:
        !confirmed.value &&
        endError.value === null &&
        (end.value !== null || (oldest !== undefined && probingEnd(all, oldest))),
      atStart: at !== null,
      start: at === null ? null : (shown.findLast((r) => r.state === 'ready')?.date ?? null),
      endError: endError.value,
      listError: listed.error.value,
      listPending: toValue(options.enabled) && listed.isPending.value,
      accessLost:
        listed.error.value instanceof TdccAccessError ||
        all.some((r) => r.error instanceof TdccAccessError),
    }
  })
  return {
    history,
    retry,
    retryEnd: () => {
      attempt.value++
    },
    refetchList: () => void listed.refetch(),
  }
}
