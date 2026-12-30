import type { DBSchema } from 'idb'

import type { ListingVenue } from '@tickside/core/domain/market-day'
import type { MarketSheet, MarketSheetStore, SheetId } from '@tickside/core/domain/market-sheet'

import { database } from './database'

/**
 * The whole market's daily reports that screening reads besides prices, in IndexedDB for every page
 * of the extension: 20 to 60 KB a day and exchange. A database of its own, so that a change of shape
 * here never empties `market-days-db.ts`, which takes far longer to fetch again.
 */
/** Conditions reach back some 60 trading days; older ones are let go as new ones come. */
const KEPT_DAYS = 200

interface Stored extends MarketSheet {
  /** When the exchange gave it (epoch ms). */
  at: number
}

interface Schema extends DBSchema {
  sheets: {
    key: [SheetId, ListingVenue, string]
    value: Stored
    indexes: { at: [SheetId, ListingVenue, string, number] }
  }
}

const open = database<Schema>('tickside-market-sheets', 2, (db) => {
  const sheets = db.createObjectStore('sheets', { keyPath: ['sheet', 'venue', 'date'] })
  sheets.createIndex('at', ['sheet', 'venue', 'date', 'at'])
})

const daysBefore = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10)

export const marketSheetsDb: MarketSheetStore = {
  async dates(sheet, venue) {
    const dates = new Map<string, number>()
    // Keys of the index alone: the sheets themselves are megabytes.
    const index = (await open()).transaction('sheets').store.index('at')
    let cursor = await index.openKeyCursor(IDBKeyRange.bound([sheet, venue], [sheet, venue, []]))
    for (; cursor; cursor = await cursor.continue()) dates.set(cursor.key[2], cursor.key[3])
    return dates
  },
  sheets: async (sheet, venue, from, to) =>
    (await open()).getAll('sheets', IDBKeyRange.bound([sheet, venue, from], [sheet, venue, to])),
  async save(sheet, at) {
    const { store, done } = (await open()).transaction('sheets', 'readwrite')
    const { sheet: id, venue, date } = sheet
    const oldest = [id, venue, daysBefore(date, KEPT_DAYS)]
    await Promise.all([
      store.put({ ...sheet, at }),
      store.delete(IDBKeyRange.bound([id, venue], oldest, false, true)),
      done,
    ])
  },
}
