import { useQuery } from '@tanstack/vue-query'
import { computed, onScopeDispose, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'

import { mergeSnapshots } from '@tickside/core/compute/trade-detail'
import {
  fetchYahooTradeSnapshots,
  fetchYahooVolumeProfile,
} from '@tickside/core/data/sources/yahoo/trade-detail'
import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import type {
  TradeSnapshot,
  TradeSnapshotPage,
  VolumeProfilePeriod,
} from '@tickside/core/domain/trade-detail'

import { usePollWhileOpen } from './poll'

export { SNAPSHOT_PAGE } from '@tickside/core/services/trade-detail'

/*
 * 明細 and 分價 (data-sources §15): Yahoo's 5-second snapshots and volume at price, fetched only by
 * the tab that shows them and polled only while the Taiwan market can move. Core's data/
 * functions are used directly rather than `services/trade-detail` (which fetches both periods at
 * once, and pages for the MCP): each tab asks for its own part, and the section's ErrorState needs
 * the original SourceError (same reasoning as the chips queries, frontend.md). Not persisted: the
 * data is live, and a stale snapshot would be read as now.
 */

/** Yahoo's rows are 5 seconds apart: polling faster finds nothing new. */
export const SNAPSHOT_POLL_MS = 5_000
/** The day's ladder only grows a few lots per poll; half the quote's pace is plenty. */
const DAY_PROFILE_POLL_MS = 10_000
/** The quarter includes today's trades, but ten three-month ranges barely move in a minute. */
const QUARTER_PROFILE_POLL_MS = 60_000

/** Volume at price: the day's every traded price, or the quarter's ten ranges. */
export function useVolumeProfile(
  id: MaybeRefOrGetter<InstrumentId>,
  period: MaybeRefOrGetter<VolumeProfilePeriod>,
) {
  const ms = computed(() =>
    toValue(period) === 'day' ? DAY_PROFILE_POLL_MS : QUARTER_PROFILE_POLL_MS,
  )
  const poll = usePollWhileOpen(DAY_PROFILE_POLL_MS, () => [venueOf(toValue(id))])
  return useQuery({
    queryKey: computed(() => ['volume-profile', toValue(id), toValue(period)] as const),
    queryFn: ({ queryKey: [, key, range], signal }) => fetchYahooVolumeProfile(key, range, signal),
    staleTime: ms,
    refetchInterval: computed(() => (poll.value === false ? false : ms.value)),
  })
}

/** The snapshots loaded so far: newest first and contiguous, so no row is ever skipped. */
export interface SnapshotRun {
  rows: TradeSnapshot[]
  /** Rows the day had at the latest answer. */
  total: number
  /** The oldest loaded row is the day's first. */
  complete: boolean
}

/**
 * The run after a fresh first page (the newest 30). It joins the run when the two overlap, the
 * page winning: Yahoo shows the newest row before its 5 seconds end and rewrites it afterwards
 * (data-sources §15). When
 * the page is entirely newer than the run (the panel was hidden while more than a page of rows
 * came in, or a new day began), joining would leave a hole, so the run starts over from the page.
 */
export function withLatest(run: SnapshotRun | null, page: TradeSnapshotPage): SnapshotRun {
  const fresh = { rows: page.snapshots, total: page.total, complete: page.nextOffset === null }
  const newest = run?.rows[0]
  const oldestOfPage = page.snapshots.at(-1)
  if (!run || !newest || !oldestOfPage || oldestOfPage.time > newest.time) return fresh
  return {
    rows: mergeSnapshots(run.rows, page.snapshots),
    total: page.total,
    complete: run.complete || fresh.complete,
  }
}

/**
 * Where the next older page starts: one past the rows already loaded. Offsets count from the
 * newest row at the time of the request, so rows added since the last first page only make the
 * older page overlap the run (merged away), never skip past it.
 */
export const olderOffset = (run: SnapshotRun) => run.rows.length

/** The run after an older page arrives. */
export function withOlder(run: SnapshotRun, page: TradeSnapshotPage): SnapshotRun {
  return {
    rows: mergeSnapshots(run.rows, page.snapshots),
    total: Math.max(run.total, page.total),
    complete: page.nextOffset === null,
  }
}

/**
 * 明細: the newest page, polled every 5 seconds while the market trades, plus older pages loaded
 * one at a time when asked (`loadOlder`). Older pages are kept by the panel, not cached: their
 * offsets shift as the day goes on, so a cached page would not mean the same rows later.
 */
export function useTradeSnapshots(id: MaybeRefOrGetter<InstrumentId>) {
  const latest = useQuery({
    queryKey: computed(() => ['trade-snapshots', toValue(id)] as const),
    queryFn: ({ queryKey: [, key], signal }) => fetchYahooTradeSnapshots(key, 0, signal),
    staleTime: SNAPSHOT_POLL_MS,
    refetchInterval: usePollWhileOpen(SNAPSHOT_POLL_MS, () => [venueOf(toValue(id))]),
  })

  const run = shallowRef<SnapshotRun | null>(null)
  const older = shallowRef<{ loading: boolean; error: unknown }>({ loading: false, error: null })
  let controller: AbortController | null = null

  watch(
    [() => toValue(id), () => latest.data.value],
    ([key, page], previous) => {
      if (previous && previous[0] !== key) {
        controller?.abort()
        run.value = null
        older.value = { loading: false, error: null }
      }
      if (page) run.value = withLatest(run.value, page)
    },
    { immediate: true },
  )

  async function loadOlder() {
    const current = run.value
    if (!current || current.complete || older.value.loading) return
    const key = toValue(id)
    controller = new AbortController()
    older.value = { loading: true, error: null }
    try {
      const page = await fetchYahooTradeSnapshots(key, olderOffset(current), controller.signal)
      // Polls joined meanwhile keep the run's oldest row; a run that started over (withLatest)
      // no longer ends where this page begins, so the page would leave a hole.
      const now = run.value
      if (toValue(id) !== key || !now || now.rows.at(-1)?.time !== current.rows.at(-1)?.time) {
        older.value = { loading: false, error: null }
        return
      }
      run.value = withOlder(now, page)
      older.value = { loading: false, error: null }
    } catch (error) {
      if (controller.signal.aborted) return
      older.value = { loading: false, error }
    }
  }

  onScopeDispose(() => controller?.abort())

  return { latest, run, older, loadOlder }
}
