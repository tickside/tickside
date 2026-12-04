import { QueryClient } from '@tanstack/vue-query'
import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { saveQueryCache } from '@/platform/user-data/query-cache-storage'

import { restoreQueryCache, snapshotQueries } from './persistence'

const HOUR = 60 * 60_000
const NOW = 1_800_000_000_000

beforeEach(() => {
  fakeBrowser.reset()
})

describe('snapshotQueries', () => {
  it('keeps only persistable, successful, unexpired queries', () => {
    const client = new QueryClient()
    client.setQueryData(['quotes', 'mis', 'tse:2330'], { a: 1 }, { updatedAt: NOW - HOUR })
    client.setQueryData(['directory', 'tw'], [1], { updatedAt: NOW - 13 * HOUR }) // past 12 h
    client.setQueryData(['search', 'us', 'NVDA'], [2], { updatedAt: NOW }) // not persisted
    expect(snapshotQueries(client, NOW)).toEqual([
      { key: ['quotes', 'mis', 'tse:2330'], data: { a: 1 }, updatedAt: NOW - HOUR },
    ])
  })
})

describe('restoreQueryCache', () => {
  it('round-trips a snapshot into a new client, keeping the original timestamps', async () => {
    const source = new QueryClient()
    source.setQueryData(
      ['candles', '1m', 'tse:2330'],
      { 'tse:2330': [] },
      { updatedAt: NOW - 5_000 },
    )
    await saveQueryCache(snapshotQueries(source, NOW))

    const target = new QueryClient()
    await restoreQueryCache(target, NOW)
    expect(target.getQueryData(['candles', '1m', 'tse:2330'])).toEqual({ 'tse:2330': [] })
    expect(target.getQueryState(['candles', '1m', 'tse:2330'])?.dataUpdatedAt).toBe(NOW - 5_000)
  })

  it('skips entries that expired while the popup was closed', async () => {
    await saveQueryCache([{ key: ['quotes', 'mis', 'x'], data: 1, updatedAt: NOW - 25 * HOUR }])
    const client = new QueryClient()
    await restoreQueryCache(client, NOW)
    expect(client.getQueryData(['quotes', 'mis', 'x'])).toBeUndefined()
  })

  it('ignores snapshots written by an incompatible cache version', async () => {
    await fakeBrowser.storage.local.set({
      'query-cache': { v: 999, entries: [{ key: ['quotes'], data: 1, updatedAt: NOW }] },
    })
    const client = new QueryClient()
    await restoreQueryCache(client, NOW)
    expect(client.getQueryCache().getAll()).toHaveLength(0)
  })
})
