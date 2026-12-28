import type {
  AdjustmentRecord,
  DateState,
  ListingVenue,
  MarketDay,
  MarketDayStore,
} from '@tickside/core/domain/market-day'

/**
 * Whole-market daily closes in IndexedDB (ADR 0025), one database for every page of the
 * extension: a year of both exchanges is about 20 MB, past what `chrome.storage.local` holds.
 * All of it can be fetched again, so a change of shape bumps `VERSION` and starts empty.
 */
const NAME = 'tickside-market-days'
/** 3: 2 may hold prices from before a stock was listed, for a few hours of development only. */
const VERSION = 3

/** `MarketDay` with its `state` (`SavedState`), by `[venue, date]`. */
const DAYS = 'days'
/** Its index by `[venue, state, date]`. */
const BY_STATE = 'state'
/** `{ venue, date }` of the dates known to have no session, by `[venue, date]`. */
const CLOSED = 'closed'
/** `AdjustmentRecord` by venue. */
const ADJUSTMENTS = 'adjustments'

let opened: Promise<IDBDatabase> | undefined

function open(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(NAME, VERSION)
    request.addEventListener('upgradeneeded', () => {
      const db = request.result
      for (const name of Array.from(db.objectStoreNames)) db.deleteObjectStore(name)
      db.createObjectStore(DAYS, { keyPath: ['venue', 'date'] }).createIndex(BY_STATE, [
        'venue',
        'state',
        'date',
      ])
      db.createObjectStore(CLOSED, { keyPath: ['venue', 'date'] })
      db.createObjectStore(ADJUSTMENTS)
    })
    request.addEventListener('success', () => {
      const db = request.result
      // Another page runs a newer version, or the browser cleared the data: let go, and open
      // again on the next use.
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

async function read<T>(name: string, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return answer(run(db.transaction(name).objectStore(name)))
}

/** Resolves once the write is committed, not merely accepted: a full disk fails at the commit. */
async function write(name: string, run: (store: IDBObjectStore) => void): Promise<void> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(name, 'readwrite')
    const fail = () => reject(transaction.error ?? new Error('IndexedDB'))
    transaction.addEventListener('complete', () => resolve())
    transaction.addEventListener('abort', fail)
    transaction.addEventListener('error', fail)
    run(transaction.objectStore(name))
  })
}

/** Dates are `YYYY-MM-DD`, so they order as text; `~` comes after every digit. */
const everyDate = (venue: ListingVenue) => IDBKeyRange.bound([venue, ''], [venue, '~'])

const datesOf = (keys: IDBValidKey[]) =>
  keys.flatMap((key) => (Array.isArray(key) && typeof key[1] === 'string' ? key[1] : []))

export const marketDaysDb: MarketDayStore = {
  async dates(venue) {
    const [saved, early, closed] = await Promise.all([
      read(DAYS, (store) => store.getAllKeys(everyDate(venue))),
      read(DAYS, (store) =>
        store.index(BY_STATE).getAllKeys(IDBKeyRange.bound([venue, 'early'], [venue, 'early', []])),
      ),
      read(CLOSED, (store) => store.getAllKeys(everyDate(venue))),
    ])
    return new Map<string, DateState>([
      ...datesOf(closed).map((date) => [date, 'closed'] as const),
      ...datesOf(saved).map((date) => [date, 'final'] as const),
      ...datesOf(early).map((date) => [date, 'early'] as const),
    ])
  },
  days: (venue, from, to) =>
    read(DAYS, (store): IDBRequest<MarketDay[]> =>
      store.getAll(IDBKeyRange.bound([venue, from], [venue, to])),
    ),
  saveDay: (day, state) => write(DAYS, (store) => store.put({ ...day, state })),
  saveClosed: (venue, date) => write(CLOSED, (store) => store.put({ venue, date })),
  adjustments: async (venue) =>
    (await read(ADJUSTMENTS, (store): IDBRequest<AdjustmentRecord | undefined> =>
      store.get(venue),
    )) ?? null,
  saveAdjustments: (venue, record) => write(ADJUSTMENTS, (store) => store.put(record, venue)),
}
