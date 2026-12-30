import type { DBSchema } from 'idb'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { StockDataset, StockRows } from '@tickside/core/domain/stock-rows'

import { database } from './database'

interface Stored extends StockRows {
  dataset: StockDataset
  id: InstrumentId
}
interface Schema extends DBSchema {
  rows: {
    key: [StockDataset, InstrumentId]
    value: Stored
    indexes: { asked: number }
  }
}

/**
 * What 選股 has asked for a stock at a time (ADR 0027), in IndexedDB for every page of the
 * extension: under a KB each, but 13 minutes of asking for the whole market. One record a stock,
 * replaced by the next. A database of its own, so that a change of shape here empties nothing else.
 */
const open = database<Schema>('tickside-stock-rows', 1, (db) => {
  db.createObjectStore('rows', { keyPath: ['dataset', 'id'] }).createIndex('asked', 'asked')
})
/** Not asked for this long, they are too old to list anything by. */
const KEPT_MS = 14 * 24 * 60 * 60_000

const rowsOf = ({ date, value, asked }: Stored): StockRows => ({ date, value, asked })

export const stockRowsDb = {
  /** Of every stock there is any of, the old ones let go. */
  async all(dataset: StockDataset): Promise<Map<InstrumentId, StockRows>> {
    const { store, done } = (await open()).transaction('rows', 'readwrite')
    const read = async () => {
      const old = await store
        .index('asked')
        .getAllKeys(IDBKeyRange.upperBound(Date.now() - KEPT_MS))
      await Promise.all(old.map((key) => store.delete(key)))
      return store.getAll(IDBKeyRange.bound([dataset], [dataset, []]))
    }
    const [found] = await Promise.all([read(), done])
    return new Map(found.map((one) => [one.id, rowsOf(one)]))
  },
  async one(dataset: StockDataset, id: InstrumentId): Promise<StockRows | undefined> {
    const found = await (await open()).get('rows', [dataset, id])
    return found && rowsOf(found)
  },
  async save(dataset: StockDataset, id: InstrumentId, rows: StockRows): Promise<void> {
    await (await open()).put('rows', { dataset, id, ...rows })
  },
}
