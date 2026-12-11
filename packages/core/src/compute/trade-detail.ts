import type { TradeSnapshot, VolumeBin, VolumeProfile } from '../domain/trade-detail'

/**
 * Pages of snapshots as one list, newest first, each row once. Pages fetched at different times
 * overlap (offsets shift as rows are added) but never leave a gap, so a row is known by its time.
 * A row repeated keeps the later page's version: pass pages oldest-fetched first, since Yahoo
 * shows the newest row before its 5 seconds end and rewrites it afterwards (data-sources §15).
 */
export function mergeSnapshots(...pages: readonly (readonly TradeSnapshot[])[]): TradeSnapshot[] {
  const byTime = new Map<number, TradeSnapshot>()
  for (const page of pages) for (const row of page) byTime.set(row.time, row)
  return [...byTime.values()].toSorted((a, b) => b.time - a.time)
}

export interface VolumeProfileSummary {
  /** Lots over every bin. */
  total: number
  /** The bin with the most volume (the higher price on a tie); `null` without volume. */
  peak: VolumeBin | null
  /**
   * Lots traded above, at and below `price`. A range bin counts as `at` when it contains the price.
   * `null` without a price.
   */
  around: { above: number; at: number; below: number } | null
}

export function summarizeVolumeProfile(
  profile: VolumeProfile,
  price?: number | null,
): VolumeProfileSummary {
  let total = 0
  let peak: VolumeBin | null = null
  const around = { above: 0, at: 0, below: 0 }
  for (const bin of profile.bins) {
    total += bin.volume
    if (bin.volume > 0 && (!peak || bin.volume > peak.volume)) peak = bin
    if (price === null || price === undefined) continue
    if (bin.from > price) around.above += bin.volume
    else if (bin.to < price) around.below += bin.volume
    else around.at += bin.volume
  }
  return { total, peak, around: price === null || price === undefined ? null : around }
}
