/**
 * The last answer of each post-close dataset by security, in IndexedDB, for every page of the
 * extension (ADR 0029): one record each, replaced by the next, never accumulated. Its own
 * database, so that a change here never empties `market-days-db.ts`. All of it can be fetched
 * again.
 */
export interface PostCloseRecord<T = unknown> {
  data: T
  /** What `data` describes, ordered as text: a later one is newer data. */
  asOf: string
  /** When the source gave `data` (epoch ms). */
  at: number
  /** When the source was last asked, whatever it answered (epoch ms). */
  asked: number
}

interface Stored<T = unknown> extends PostCloseRecord<T> {
  key: string
  /** The shape of `data`; another one is as good as none. */
  shape: number
}

const NAME = 'tickside-post-close'
const STORE = 'answers'
const BY_ASKED = 'asked'
/** Not asked for this long: looked at once, or no longer followed. */
const KEPT_MS = 7 * 24 * 60 * 60_000

/** Of two answers the one with the newer data, on a tie the later one; asked when either was. */
export function newerAnswer<T>(a: PostCloseRecord<T>, b: PostCloseRecord<T>): PostCloseRecord<T> {
  const kept = a.asOf === b.asOf ? (a.at > b.at ? a : b) : a.asOf > b.asOf ? a : b
  return { data: kept.data, asOf: kept.asOf, at: kept.at, asked: Math.max(a.asked, b.asked) }
}

/**
 * Whether a record is any good: of this shape, and not from the future, as when the computer's
 * clock was ahead for a while. By its own times that one would not be asked for again until then.
 */
const usable = (found: Stored | undefined, shape: number, now: number) =>
  found?.shape === shape && found.asked <= now

let opened: Promise<IDBDatabase> | undefined

function open(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(NAME, 1)
    request.addEventListener('upgradeneeded', () => {
      request.result.createObjectStore(STORE, { keyPath: 'key' }).createIndex(BY_ASKED, 'asked')
    })
    request.addEventListener('success', () => {
      const db = request.result
      // The browser cleared the data, or a newer version wants in: open again on the next use.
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

export const postCloseDb = {
  async load<T>(key: string, shape: number): Promise<PostCloseRecord<T> | undefined> {
    const db = await open()
    return new Promise((resolve, reject) => {
      // `T` is the caller's word for `shape`: data of another shape has another number.
      const request: IDBRequest<Stored<T> | undefined> = db
        .transaction(STORE)
        .objectStore(STORE)
        .get(key)
      request.addEventListener('success', () => {
        const found = request.result
        resolve(usable(found, shape, Date.now()) ? found : undefined)
      })
      request.addEventListener('error', () => reject(request.error ?? new Error('IndexedDB')))
    })
  },

  /**
   * Keeps `record` unless another page kept a newer one meanwhile: compared and written in one
   * transaction, which the database runs one at a time. Resolves, once committed, with the one
   * that stayed.
   */
  async save<T>(
    key: string,
    shape: number,
    record: PostCloseRecord<T>,
    now = Date.now(),
  ): Promise<PostCloseRecord<T>> {
    const db = await open()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readwrite')
      const fail = () => reject(transaction.error ?? new Error('IndexedDB'))
      let kept = record
      transaction.addEventListener('complete', () => resolve(kept))
      transaction.addEventListener('abort', fail)
      transaction.addEventListener('error', fail)
      const store = transaction.objectStore(STORE)
      const current: IDBRequest<Stored<T> | undefined> = store.get(key)
      current.addEventListener('success', () => {
        const known = current.result
        if (known && usable(known, shape, now)) kept = newerAnswer(known, record)
        store.put({ ...kept, key, shape } satisfies Stored)
      })
      const old = store.index(BY_ASKED).openKeyCursor(IDBKeyRange.upperBound(now - KEPT_MS))
      old.addEventListener('success', () => {
        if (!old.result) return
        // This runs before `put` above, which the deletion would then follow.
        if (old.result.primaryKey !== key) store.delete(old.result.primaryKey)
        old.result.continue()
      })
    })
  },
}
