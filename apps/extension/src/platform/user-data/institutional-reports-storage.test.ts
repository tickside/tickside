import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import type { InstitutionalTotals } from '@tickside/core/domain/chips'

import {
  bucketKey,
  flush,
  loadReport,
  resetReportBuckets,
  saveReport,
} from './institutional-reports-storage'

const flow = (net: number) => ({ buy: 10, sell: 10 - net, net })
const day = (date: string): InstitutionalTotals => ({
  date,
  foreign: flow(1),
  foreignDealer: null,
  trust: flow(2),
  dealer: flow(3),
  dealerSelf: null,
  dealerHedge: null,
  total: flow(6),
})

beforeEach(() => {
  fakeBrowser.reset()
  resetReportBuckets()
})

describe('institutional reports storage', () => {
  it('keeps reports across pages, apart per market and period', async () => {
    await saveReport('twse', 'd', '2025-12-31', day('2025-12-31'))
    await flush()
    resetReportBuckets() // a new page: only storage remains

    expect(await loadReport('twse', 'd', '2025-12-31')).toEqual(day('2025-12-31'))
    expect(await loadReport('twse', 'd', '2025-12-30')).toBeUndefined()
    expect(await loadReport('tpex', 'd', '2025-12-31')).toBeUndefined()
    expect(await loadReport('twse', 'w', '2025-12-31')).toBeUndefined()
  })

  it('writes one bucket per year, so a page of history rewrites only its years', async () => {
    await saveReport('twse', 'd', '2025-12-31', day('2025-12-31'))
    await saveReport('twse', 'd', '2026-01-02', day('2026-01-02'))
    await flush()
    const stored = await fakeBrowser.storage.local.get(null)
    expect(Object.keys(stored).toSorted()).toEqual([
      bucketKey('twse', 'd', '2025-12-31'),
      bucketKey('twse', 'd', '2026-01-02'),
    ])
  })

  it('ignores a bucket in an unknown shape instead of rendering it', async () => {
    await fakeBrowser.storage.local.set({
      [bucketKey('twse', 'd', '2025-12-31')]: { v: 1, entries: { '2025-12-31': { date: 1 } } },
    })
    expect(await loadReport('twse', 'd', '2025-12-31')).toBeUndefined()
  })
})

/** The anchors stored in a bucket, sorted; `[]` when the bucket is missing. */
async function storedAnchors(key: string): Promise<string[]> {
  const value: unknown = (await fakeBrowser.storage.local.get(key))[key]
  if (typeof value !== 'object' || value === null || !('entries' in value)) return []
  const entries: unknown = value.entries
  return typeof entries === 'object' && entries !== null ? Object.keys(entries).toSorted() : []
}

describe('institutional reports storage, batched writes', () => {
  afterEach(() => vi.useRealTimers())
  it('writes a moment after the last save, once for several saves', async () => {
    vi.useFakeTimers()
    const set = vi.spyOn(fakeBrowser.storage.local, 'set')
    await saveReport('twse', 'd', '2025-12-30', day('2025-12-30'))
    await saveReport('twse', 'd', '2025-12-31', day('2025-12-31'))
    expect(set).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(set).toHaveBeenCalledTimes(1)
    expect(await storedAnchors(bucketKey('twse', 'd', '2025-12-31'))).toEqual([
      '2025-12-30',
      '2025-12-31',
    ])
  })

  it('keeps a save that arrives while a write is under way', async () => {
    vi.useFakeTimers()
    const local = fakeBrowser.storage.local
    const original = local.set.bind(local)
    let release!: () => void
    const set = vi.spyOn(local, 'set').mockImplementationOnce(async (items) => {
      // Snapshot now, finish later: the save below lands between the two.
      const snapshot = structuredClone(items)
      await new Promise<void>((resolve) => (release = resolve))
      await original(snapshot)
    })
    await saveReport('twse', 'd', '2025-12-30', day('2025-12-30'))
    const writing = flush()
    await vi.waitFor(() => expect(set).toHaveBeenCalledTimes(1))
    await saveReport('twse', 'd', '2025-12-31', day('2025-12-31'))
    release()
    await writing
    await vi.advanceTimersByTimeAsync(1_000)
    // The first write had only 12/30; 12/31 needs a write of its own.
    const keys = await storedAnchors(bucketKey('twse', 'd', '2025-12-31'))
    expect(keys.toSorted()).toEqual(['2025-12-30', '2025-12-31'])
  })

  it('merges what another page saved into the same year instead of overwriting it', async () => {
    await saveReport('twse', 'd', '2025-12-30', day('2025-12-30'))
    // Another page (the popup beside a side panel) wrote the bucket after this page read it.
    await fakeBrowser.storage.local.set({
      [bucketKey('twse', 'd', '2025-12-31')]: {
        v: 1,
        entries: { '2025-12-29': day('2025-12-29') },
      },
    })
    await flush()
    expect(await storedAnchors(bucketKey('twse', 'd', '2025-12-31'))).toEqual([
      '2025-12-29',
      '2025-12-30',
    ])
  })
})
