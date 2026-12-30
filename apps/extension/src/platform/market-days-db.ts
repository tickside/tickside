import type { DBSchema } from 'idb'

import type {
  AdjustmentRecord,
  DateState,
  ListingVenue,
  MarketDay,
  MarketDayStore,
  SavedState,
} from '@tickside/core/domain/market-day'

import { database } from './database'

/**
 * Whole-market daily closes in IndexedDB (ADR 0025), one database for every page of the
 * extension: a year of both exchanges is about 20 MB, past what `chrome.storage.local` holds.
 */
interface Schema extends DBSchema {
  days: {
    key: [ListingVenue, string]
    value: MarketDay & { state: SavedState }
    indexes: { state: [ListingVenue, SavedState, string] }
  }
  /** Dates known to have no session. */
  closed: { key: [ListingVenue, string]; value: { venue: ListingVenue; date: string } }
  adjustments: { key: ListingVenue; value: AdjustmentRecord }
}

/** 3: 2 may hold prices from before a stock was listed, for a few hours of development only. */
const open = database<Schema>('tickside-market-days', 3, (db) => {
  const days = db.createObjectStore('days', { keyPath: ['venue', 'date'] })
  days.createIndex('state', ['venue', 'state', 'date'])
  db.createObjectStore('closed', { keyPath: ['venue', 'date'] })
  db.createObjectStore('adjustments')
})

/** Dates are `YYYY-MM-DD`, so they order as text; `~` comes after every digit. */
const everyDate = (venue: ListingVenue) => IDBKeyRange.bound([venue, ''], [venue, '~'])

export const marketDaysDb: MarketDayStore = {
  async dates(venue) {
    const db = await open()
    const everyEarly = IDBKeyRange.bound([venue, 'early'], [venue, 'early', []])
    const [saved, early, closed] = await Promise.all([
      db.getAllKeys('days', everyDate(venue)),
      db.getAllKeysFromIndex('days', 'state', everyEarly),
      db.getAllKeys('closed', everyDate(venue)),
    ])
    return new Map<string, DateState>([
      ...closed.map(([, date]) => [date, 'closed'] as const),
      ...saved.map(([, date]) => [date, 'final'] as const),
      ...early.map(([, date]) => [date, 'early'] as const),
    ])
  },
  days: async (venue, from, to) =>
    (await open()).getAll('days', IDBKeyRange.bound([venue, from], [venue, to])),
  async saveDay(day, state) {
    await (await open()).put('days', { ...day, state })
  },
  async saveClosed(venue, date) {
    await (await open()).put('closed', { venue, date })
  },
  adjustments: async (venue) => (await (await open()).get('adjustments', venue)) ?? null,
  async saveAdjustments(venue, record) {
    await (await open()).put('adjustments', record, venue)
  },
}
