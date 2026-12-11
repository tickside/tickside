import { describe, expect, it } from 'vitest'

import type { TradeSnapshot, TradeSnapshotPage } from '@tickside/core/domain/trade-detail'

import { olderOffset, withLatest, withOlder, type SnapshotRun } from './trade-detail'

// Rows of one day by index from the day's first row (0): newer rows have larger indices.
const row = (i: number): TradeSnapshot => ({
  time: 1_000_000 + i * 5000,
  price: 100,
  change: 0,
  volume: i,
})
/** The page Yahoo answers at `offset` when the day has `total` rows (newest first, 30 a page). */
function page(total: number, offset = 0): TradeSnapshotPage {
  const newest = total - 1 - offset
  const snapshots = Array.from({ length: Math.min(30, newest + 1) }, (_, k) => row(newest - k))
  const next = offset + 30
  return { snapshots, total, nextOffset: next < total ? next : null }
}
const indices = (run: SnapshotRun) => run.rows.map((r) => r.volume)
const contiguous = (run: SnapshotRun) =>
  indices(run).every((v, k, all) => k === 0 || all[k - 1] === v + 1)

describe('明細 run of snapshots', () => {
  it('pages back with no gap and no repeat while rows keep arriving', () => {
    let run = withLatest(null, page(100))
    // Three rows arrive, the first page is polled, then the reader asks for older rows; two more
    // arrive before that request is answered (the offsets shift under it).
    run = withLatest(run, page(103))
    run = withOlder(run, page(105, olderOffset(run)))
    expect(contiguous(run)).toBe(true)
    expect(indices(run)[0]).toBe(102)
    expect(run.rows.length).toBe(61) // 30 + 3 new, then an older page overlapping by 2
    expect(new Set(indices(run)).size).toBe(run.rows.length)
  })

  it('reaches the day’s first row and says so', () => {
    let run = withLatest(null, page(45))
    expect(run.complete).toBe(false)
    run = withOlder(run, page(45, olderOffset(run)))
    expect(run.complete).toBe(true)
    expect(indices(run).at(-1)).toBe(0)
    expect(run.rows.length).toBe(45)
  })

  it('starts over when a fresh first page no longer touches the run (a hidden panel, a new day)', () => {
    let run = withLatest(null, page(100))
    run = withOlder(run, page(100, 30))
    run = withLatest(run, page(200))
    expect(indices(run)).toEqual(indices(withLatest(null, page(200))))
    expect(contiguous(run)).toBe(true)
  })

  it('keeps the older rows when the first page overlaps them', () => {
    let run = withLatest(null, page(100))
    run = withOlder(run, page(100, 30))
    run = withLatest(run, page(110))
    expect(run.rows.length).toBe(70)
    expect(contiguous(run)).toBe(true)
    expect(run.total).toBe(110)
  })

  it('takes the newest row as rewritten by the next poll', () => {
    // Yahoo shows a row before its 5 seconds end (2409 on 2026-12-11: 1 lot, then 6).
    const first = page(100)
    const partial = {
      ...first,
      snapshots: [{ ...row(99), volume: 1 }, ...first.snapshots.slice(1)],
    }
    const finished = {
      ...first,
      snapshots: [{ ...row(99), price: 101, volume: 6 }, ...first.snapshots.slice(1)],
    }
    const run = withLatest(withLatest(null, partial), finished)
    expect(run.rows[0]).toMatchObject({ price: 101, volume: 6 })
    expect(run.rows).toHaveLength(30)
  })

  it('treats a day with fewer than a page of rows as complete', () => {
    expect(withLatest(null, page(7)).complete).toBe(true)
  })
})
