import {
  focusManager,
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryState,
} from '@tanstack/vue-query'
import { useIntervalFn } from '@vueuse/core'
import { computed, onScopeDispose, toValue, watch, type MaybeRefOrGetter } from 'vue'

import { background, hurry } from '@tickside/core/data/http/rate-limiter'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { HolidayCalendar } from '@tickside/core/domain/market'
import type { PostCloseAnswer } from '@tickside/core/domain/publication'
import { newerAnswer, postCloseDb, type PostCloseRecord } from '@/platform/post-close-db'

import { useMarketCalendars } from './calendars'

/**
 * Post-close data, kept on disk until the next is due (ADR 0029). One query per source and `K`
 * (a security, unless the source says otherwise) serves every place that shows it. What was kept
 * is shown at once; the source is asked only when `due` says there may be news, or by hand.
 */
export interface PostCloseSource<T, K extends string = InstrumentId> {
  /** Names the query and the record on disk. */
  name: string
  /** Of `T`: another number and what is on disk is fetched again. */
  shape: number
  /** `partial`: good enough to show, but not to keep. */
  fetch(
    client: QueryClient,
    key: K,
    signal: AbortSignal | undefined,
  ): Promise<{ data: T; partial?: boolean }>
  /**
   * What the data describes, starting with its latest day; ordered as text, a later one is newer.
   * Empty when the source has nothing, which is never kept: it may only be not out yet.
   */
  asOf(data: T): string
  due(known: PostCloseAnswer, now: Date, holidays?: HolidayCalendar): boolean
  /** Others await the same request, so leaving the page must not cancel it. */
  shared?: boolean
}

/** A request that failed is tried again after this, while someone is looking. */
const RETRY_MS = 5 * 60_000
const TICK_MS = 60_000

const keyOf = <K extends string>(source: { name: string }, key: K) =>
  ['post-close', source.name, key] as const
const answerOf = ({ asOf, at, asked }: PostCloseRecord): PostCloseAnswer => ({
  latest: asOf.slice(0, 10),
  at,
  asked,
})

/** Unhurried requests on their way, for one who opens that very security meanwhile. */
const quietly = new Map<string, AbortSignal>()
function hurryUp(key: readonly unknown[]) {
  const quiet = quietly.get(key.join())
  if (quiet) hurry(quiet)
}

type Due<T> = (known: PostCloseRecord<T>) => boolean

/** From when the computer's clock was ahead: by its own times it would not be due until then. */
const fromTheFuture = ({ asked }: PostCloseRecord) => asked > Date.now()
const isDue = <T, K extends string>(
  source: PostCloseSource<T, K>,
  known: PostCloseRecord<T>,
  holidays: HolidayCalendar | undefined,
) => fromTheFuture(known) || source.due(answerOf(known), new Date(), holidays)

async function answer<T, K extends string>(
  client: QueryClient,
  source: PostCloseSource<T, K>,
  key: K,
  due: Due<T>,
  signal: AbortSignal | undefined,
): Promise<PostCloseRecord<T>> {
  const queryKey = keyOf(source, key)
  const diskKey = `${source.name}:${key}`
  let known = client.getQueryData<PostCloseRecord<T>>(queryKey)
  if (known && fromTheFuture(known)) known = undefined
  const stored = await postCloseDb.load<T>(diskKey, source.shape).catch(() => undefined)
  // Not seen here yet: from an earlier visit, or another page asked since.
  if (stored && (!known || stored.asked > known.asked)) {
    known = known ? newerAnswer(known, stored) : stored
    if (!due(known)) return known
    // Shown while the source answers; the request goes on.
    client.setQueryData(queryKey, known)
  }
  const { data, partial = false } = await source.fetch(client, key, signal)
  const asked = Date.now()
  // Without a time of its own a partial answer never counts as final, nor replaces a whole one.
  const next = { data, asOf: source.asOf(data), at: partial ? 0 : asked, asked }
  // For minutes after publishing Yahoo answers with the new day and the previous one in turn
  // (data-sources §11): what is shown never goes back, but a same-day correction replaces it.
  const kept = known ? newerAnswer(known, next) : next
  if (partial || next.asOf === '') return kept
  // What stays is the newer of this and what another page kept while this one was asking.
  return postCloseDb.save(diskKey, source.shape, kept).catch((error: unknown) => {
    console.warn(`[tickside] could not keep ${diskKey}`, error)
    return kept
  })
}

/** For one who needs the data without showing it as it is. */
export async function askPostClose<T>(
  client: QueryClient,
  source: PostCloseSource<T>,
  id: InstrumentId,
  {
    holidays,
    needs = '',
    unhurried = false,
  }: {
    holidays?: HolidayCalendar
    /** The day the caller cannot do without: until it is there, asked for more often. */
    needs?: string
    /** Nobody is looking at this one, so it gives way to what they do look at. */
    unhurried?: boolean
  } = {},
): Promise<T> {
  const queryKey = keyOf(source, id)
  const due: Due<T> = (known) =>
    isDue(source, known, holidays) ||
    // A little less than the caller's own pace, so that asking on schedule gets a new answer.
    (known.asOf < needs && Date.now() - known.asked >= RETRY_MS - TICK_MS)
  if (!unhurried) hurryUp(queryKey)
  const record = await client.fetchQuery({
    queryKey,
    queryFn: async () => {
      if (!unhurried) return answer(client, source, id, due, undefined)
      const own = background(new AbortController().signal)
      quietly.set(queryKey.join(), own)
      try {
        return await answer(client, source, id, due, own)
      } finally {
        quietly.delete(queryKey.join())
      }
    },
    networkMode: 'offlineFirst',
    staleTime: ({ state }) => (state.data && !due(state.data) ? Infinity : 0),
  })
  return record.data
}

/** The query of one `key`, for `useQueries`: shown from disk, and asked for when due on mount. */
export function postCloseOptions<T, K extends string>(
  client: QueryClient,
  source: PostCloseSource<T, K>,
  key: K,
  holidays: () => HolidayCalendar | undefined,
) {
  const due: Due<T> = (known) => isDue(source, known, holidays())
  return {
    queryKey: keyOf<string>(source, key),
    queryFn: (context: { signal: AbortSignal }) => {
      // Reading the signal is what makes the query cancel when nobody shows it any more.
      const signal = source.shared ? undefined : context.signal
      return answer(client, source, key, due, signal)
    },
    // What is on disk needs no connection.
    networkMode: 'offlineFirst' as const,
    staleTime: ({ state }: { state: { data?: PostCloseRecord<T> } }) =>
      state.data && !due(state.data) ? Infinity : 0,
  }
}

/** A source's data for what is on the page, asked for again when more may be out. */
export function usePostClose<T, V, K extends string = InstrumentId>(
  source: PostCloseSource<T, K>,
  key: MaybeRefOrGetter<K>,
  view: (data: T) => V,
  enabled: MaybeRefOrGetter<boolean> = true,
) {
  const client = useQueryClient()
  const calendars = useMarketCalendars()
  const holidays = () => calendars.value.tse
  const due: Due<T> = (known) => isDue(source, known, holidays())
  const queryKey = computed(() => keyOf<string>(source, toValue(key)))
  const query = useQuery(
    computed(() => ({
      ...postCloseOptions(client, source, toValue(key), holidays),
      enabled: toValue(enabled),
      select: (record: PostCloseRecord<T>) => view(record.data),
    })),
  )
  watch(queryKey, hurryUp, { immediate: true })

  const wanted = ({ status, data, errorUpdatedAt }: QueryState<PostCloseRecord<T>>) =>
    status === 'error'
      ? Date.now() - errorUpdatedAt >= RETRY_MS && (!data || due(data))
      : data !== undefined && due(data)
  // By the clock rather than a timer set for the next publication: one that is hours away would
  // come late by as long as the computer slept.
  const check = () => {
    // Nobody is looking at a hidden page.
    if (!focusManager.isFocused() || !toValue(enabled)) return
    const state = client.getQueryState<PostCloseRecord<T>>(queryKey.value)
    if (state && wanted(state)) void query.refetch({ cancelRefetch: false })
  }
  useIntervalFn(check, TICK_MS)
  onScopeDispose(focusManager.subscribe(check))
  return query
}
