import type { MarketSheet, MarketSheetStore } from '@tickside/core/domain/market-sheet'

/**
 * The whole market's daily reports that screening reads besides prices, in IndexedDB for every page
 * of the extension: 20 to 60 KB a day and exchange. A database of its own, so that a change of shape
 * here never empties `market-days-db.ts`, which takes far longer to fetch again.
 */
const NAME = 'tickside-market-sheets'
/** All of it can be fetched again: a change of shape bumps this and starts empty. */
const VERSION = 2
/** A sheet with `at`, by `[sheet, venue, date]`. */
const STORE = 'sheets'
/** Conditions reach back some 60 trading days; older ones are let go as new ones come. */
const KEPT_DAYS = 200

interface Stored extends MarketSheet {
  /** When the exchange gave it (epoch ms). */
  at: number
}

let opened: Promise<IDBDatabase> | undefined

function open(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(NAME, VERSION)
    request.addEventListener('upgradeneeded', () => {
      const db = request.result
      for (const name of Array.from(db.objectStoreNames)) db.deleteObjectStore(name)
      db.createObjectStore(STORE, { keyPath: ['sheet', 'venue', 'date'] }).createIndex('at', [
        'sheet',
        'venue',
        'date',
        'at',
      ])
    })
    request.addEventListener('success', () => {
      const db = request.result
      // A newer version in another page, or the browser cleared the data: open again next time.
      db.addEventListener('versionchange', () => {
        db.close()
        opened = undefined
      })
      db.addEventListener('close', () => {
        opened = undefined
      })
      resolve(db)
    })
    request.addEventListener('error', () => reject(request.error ?? new Error('IndexedDB')))
  })
  opened.catch(() => {
    opened = undefined
  })
  return opened
}

const answer = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result))
    request.addEventListener('error', () => reject(request.error ?? new Error('IndexedDB')))
  })

const daysBefore = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10)

export const marketSheetsDb: MarketSheetStore = {
  async dates(sheet, venue) {
    const db = await open()
    // Keys of the index alone: the sheets themselves are megabytes.
    const range = IDBKeyRange.bound([sheet, venue], [sheet, venue, []])
    const cursor = db.transaction(STORE).objectStore(STORE).index('at').openKeyCursor(range)
    return new Promise((resolve, reject) => {
      const dates = new Map<string, number>()
      cursor.addEventListener('success', () => {
        const found = cursor.result
        if (!found) return resolve(dates)
        const [, , date, at] = Array.isArray(found.key) ? found.key : []
        if (typeof date === 'string' && typeof at === 'number') dates.set(date, at)
        found.continue()
      })
      cursor.addEventListener('error', () => reject(cursor.error ?? new Error('IndexedDB')))
    })
  },
  async sheets(sheet, venue, from, to) {
    const db = await open()
    const range = IDBKeyRange.bound([sheet, venue, from], [sheet, venue, to])
    const all: IDBRequest<Stored[]> = db.transaction(STORE).objectStore(STORE).getAll(range)
    return answer(all)
  },
  async save(sheet, at) {
    const db = await open()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readwrite')
      const fail = () => reject(transaction.error ?? new Error('IndexedDB'))
      // Once committed, not merely accepted: a full disk fails at the commit.
      transaction.addEventListener('complete', () => resolve())
      transaction.addEventListener('abort', fail)
      transaction.addEventListener('error', fail)
      const store = transaction.objectStore(STORE)
      store.put({ ...sheet, at })
      const { sheet: id, venue, date } = sheet
      const old = [id, venue, daysBefore(date, KEPT_DAYS)]
      store.delete(IDBKeyRange.bound([id, venue], old, false, true))
    })
  },
}
