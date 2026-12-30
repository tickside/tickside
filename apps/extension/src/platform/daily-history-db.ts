import type { DBSchema } from 'idb'

import type { DailyHistory } from '@tickside/core/domain/candle'
import type { InstrumentId } from '@tickside/core/domain/instrument'

import { database } from './database'

/**
 * Daily bars by security in IndexedDB, one copy each, for every page of the extension: some 10 KB
 * a stock, which in the query cache's one snapshot would be written again every few seconds of a
 * session. Its own database: `market-days-db.ts` starts empty when its shape changes, and takes
 * minutes to fill. All of it can be fetched again.
 */
export interface StoredHistory {
  id: InstrumentId
  /** What it is good for: another one means it has to be fetched again. */
  version: string
  /** Epoch ms. */
  at: number
  history: DailyHistory
}

interface Schema extends DBSchema {
  histories: { key: InstrumentId; value: StoredHistory; indexes: { at: number } }
}

const open = database<Schema>('tickside-daily-history', 1, (db) => {
  db.createObjectStore('histories', { keyPath: 'id' }).createIndex('at', 'at')
})
/** Not asked for this long: left the watchlist, or looked at once. */
const KEPT_MS = 7 * 24 * 60 * 60_000

export const dailyHistoryDb = {
  async load(ids: readonly InstrumentId[]): Promise<StoredHistory[]> {
    const { store } = (await open()).transaction('histories')
    const found = await Promise.all(ids.map((id) => store.get(id)))
    return found.filter((one) => one !== undefined)
  },
  async save(histories: readonly StoredHistory[], now = Date.now()): Promise<void> {
    const { store, done } = (await open()).transaction('histories', 'readwrite')
    const dropOld = async () => {
      const old = await store.index('at').getAllKeys(IDBKeyRange.upperBound(now - KEPT_MS))
      await Promise.all(old.map((id) => store.delete(id)))
    }
    // The old ones first: what is saved now may replace one of them.
    await Promise.all([
      dropOld().then(() => Promise.all(histories.map((one) => store.put(one)))),
      done,
    ])
  },
}
