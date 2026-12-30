import type { DBSchema } from 'idb'

import { database } from './database'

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

interface Schema extends DBSchema {
  answers: { key: string; value: Stored; indexes: { asked: number } }
}

const open = database<Schema>('tickside-post-close', 1, (db) => {
  db.createObjectStore('answers', { keyPath: 'key' }).createIndex('asked', 'asked')
})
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
 * `T` is the caller's word for `shape`: data of another shape has another number.
 */
const isUsable = <T>(found: Stored | undefined, shape: number, now: number): found is Stored<T> =>
  found?.shape === shape && found.asked <= now

export const postCloseDb = {
  async load<T>(key: string, shape: number): Promise<PostCloseRecord<T> | undefined> {
    const found = await (await open()).get('answers', key)
    return isUsable<T>(found, shape, Date.now()) ? found : undefined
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
    const { store, done } = (await open()).transaction('answers', 'readwrite')
    const replace = async () => {
      const known = await store.get(key)
      const kept = isUsable<T>(known, shape, now) ? newerAnswer(known, record) : record
      const old = await store.index('asked').getAllKeys(IDBKeyRange.upperBound(now - KEPT_MS))
      // The old ones first: this may be one of them.
      await Promise.all(old.map((one) => store.delete(one)))
      await store.put({ ...kept, key, shape })
      return kept
    }
    const [kept] = await Promise.all([replace(), done])
    return kept
  },
}
