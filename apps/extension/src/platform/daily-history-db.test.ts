import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { StoredHistory } from './daily-history-db'
import { stubIndexedDB, watchConnections } from './fake-indexeddb'

const NOW = Date.parse('2026-12-23T10:00:00+08:00')
const DAY = 86_400_000
const one = (id: StoredHistory['id'], version: string, at = NOW): StoredHistory => ({
  id,
  version,
  at,
  history: { date: ['2026-12-22'], high: [1], low: [1], close: [1], volume: [1], rescales: [] },
})

describe('dailyHistoryDb', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })
  beforeEach(() => {
    stubIndexedDB()
    vi.resetModules()
  })

  it('keeps one copy of each security, the latest', async () => {
    const { dailyHistoryDb } = await import('./daily-history-db')
    await dailyHistoryDb.save([one('tse:2330', 'monday'), one('tse:2317', 'monday')], NOW)
    await dailyHistoryDb.save([one('tse:2330', 'tuesday')], NOW)
    const found = await dailyHistoryDb.load(['tse:2330', 'tse:2317', 'tse:1101'])
    expect(found.map(({ id, version }) => [id, version])).toEqual([
      ['tse:2330', 'tuesday'],
      ['tse:2317', 'monday'],
    ])
  })

  it('drops those not renewed for a week', async () => {
    const { dailyHistoryDb } = await import('./daily-history-db')
    await dailyHistoryDb.save([one('tse:2330', 'old', NOW - 8 * DAY)], NOW - 8 * DAY)
    await dailyHistoryDb.save([one('tse:2317', 'new', NOW - 6 * DAY)], NOW - 6 * DAY)
    await dailyHistoryDb.save([one('tse:1101', 'now')], NOW)
    const found = await dailyHistoryDb.load(['tse:2330', 'tse:2317', 'tse:1101'])
    expect(found.map(({ id }) => id)).toEqual(['tse:2317', 'tse:1101'])
  })

  it('keeps what replaces one not renewed for a week', async () => {
    const { dailyHistoryDb } = await import('./daily-history-db')
    await dailyHistoryDb.save([one('tse:2330', 'old', NOW - 8 * DAY)], NOW - 8 * DAY)
    await dailyHistoryDb.save([one('tse:2330', 'now')], NOW)
    expect((await dailyHistoryDb.load(['tse:2330'])).map(({ version }) => version)).toEqual(['now'])
  })

  it('does not say it is saved when the disk is full, which shows at the commit', async () => {
    const { dailyHistoryDb } = await import('./daily-history-db')
    await dailyHistoryDb.load([])
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore) {
      const accepted: IDBRequest = this.count()
      accepted.addEventListener('success', () => this.transaction.abort())
      return accepted
    })
    await expect(dailyHistoryDb.save([one('tse:2330', 'now')], NOW)).rejects.toThrow('AbortError')
  })

  it('goes on after the browser has closed the database', async () => {
    const closeAll = watchConnections()
    const { dailyHistoryDb } = await import('./daily-history-db')
    await dailyHistoryDb.save([one('tse:2330', 'monday')], NOW)
    closeAll()
    await new Promise((resolve) => setTimeout(resolve))
    expect((await dailyHistoryDb.load(['tse:2330'])).map(({ version }) => version)).toEqual([
      'monday',
    ])
  })
})
