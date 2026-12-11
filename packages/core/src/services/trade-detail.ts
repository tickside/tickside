import { mergeSnapshots } from '../compute/trade-detail'
import {
  fetchYahooTradeSnapshots,
  fetchYahooVolumeProfile,
} from '../data/sources/yahoo/trade-detail'
import type { InstrumentId } from '../domain/instrument'
import type { TradeSnapshot, VolumeProfile } from '../domain/trade-detail'
import { settle, type Part } from './part'

/** Yahoo's fixed page size for time and sales. */
export const SNAPSHOT_PAGE = 30

export interface VolumeProfiles {
  day: Part<VolumeProfile>
  quarter: Part<VolumeProfile>
}

/** Today's volume at price and the last quarter's, side by side; one failing keeps the other. */
export async function fetchVolumeProfiles(
  id: InstrumentId,
  signal?: AbortSignal,
): Promise<VolumeProfiles> {
  const [day, quarter] = await Promise.all([
    settle(() => fetchYahooVolumeProfile(id, 'day', signal), 'no data'),
    settle(() => fetchYahooVolumeProfile(id, 'quarter', signal), 'no data'),
  ])
  return { day, quarter }
}

export interface TradeSnapshotRun {
  /** Newest first, at most `count`. */
  snapshots: TradeSnapshot[]
  /** Rows the day had at the last request. */
  total: number
  /** The offset to continue from, or `null` when the day's first row is included. */
  next: number | null
}

/**
 * `count` snapshots from `offset` rows back, one request per 30 in turn (stopping at the day's
 * first row). Rows added while paging shift later pages onto earlier ones; those repeats are
 * merged away, so a run may end a few rows short of `count` during the session.
 */
export async function fetchTradeSnapshots(
  id: InstrumentId,
  { count = SNAPSHOT_PAGE, offset = 0 }: { count?: number; offset?: number } = {},
  signal?: AbortSignal,
): Promise<TradeSnapshotRun> {
  const pages: TradeSnapshot[][] = []
  let total = 0
  let at: number | null = offset
  while (at !== null && at < offset + count) {
    const page = await fetchYahooTradeSnapshots(id, at, signal)
    pages.push(page.snapshots)
    total = page.total
    at = page.nextOffset
  }
  const end = offset + count
  return {
    snapshots: mergeSnapshots(...pages).slice(0, count),
    total,
    next: end < total ? end : null,
  }
}
