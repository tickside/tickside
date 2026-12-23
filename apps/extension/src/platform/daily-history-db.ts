import type { DailyHistory } from '@tickside/core/domain/candle'
import type { InstrumentId } from '@tickside/core/domain/instrument'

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

const NAME = 'tickside-daily-history'
const STORE = 'histories'
const BY_TIME = 'at'
/** Not asked for this long: left the watchlist, or looked at once. */
const KEPT_MS = 7 * 24 * 60 * 60_000

let opened: Promise<IDBDatabase> | undefined
const settled = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result))
    request.addEventListener('error', () => reject(request.error))
  })

function open(): Promise<IDBDatabase> {
  opened ??= (() => {
    const request = indexedDB.open(NAME, 1)
    request.addEventListener('upgradeneeded', () => {
      request.result.createObjectStore(STORE, { keyPath: 'id' }).createIndex(BY_TIME, 'at')
    })
    return settled(request)
  })().catch((error: unknown) => {
    opened = undefined
    throw error
  })
  return opened
}

export const dailyHistoryDb = {
  async load(ids: readonly InstrumentId[]): Promise<StoredHistory[]> {
    const store = (await open()).transaction(STORE).objectStore(STORE)
    const found = await Promise.all(
      ids.map((id) => settled<StoredHistory | undefined>(store.get(id))),
    )
    return found.filter((one) => one !== undefined)
  },
  async save(histories: readonly StoredHistory[], now = Date.now()): Promise<void> {
    const store = (await open()).transaction(STORE, 'readwrite').objectStore(STORE)
    const old = store.index(BY_TIME).openKeyCursor(IDBKeyRange.upperBound(now - KEPT_MS))
    old.addEventListener('success', () => {
      if (!old.result) return
      store.delete(old.result.primaryKey)
      old.result.continue()
    })
    await Promise.all(histories.map((one) => settled(store.put(one))))
  },
}
