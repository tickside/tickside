import * as fake from 'fake-indexeddb'
import { vi } from 'vitest'

/** For tests: an empty IndexedDB, with the classes `idb` tells its objects by. */
export function stubIndexedDB(): void {
  vi.stubGlobal('indexedDB', new fake.IDBFactory())
  const classes = {
    IDBCursor: fake.IDBCursor,
    IDBCursorWithValue: fake.IDBCursorWithValue,
    IDBDatabase: fake.IDBDatabase,
    IDBIndex: fake.IDBIndex,
    IDBKeyRange: fake.IDBKeyRange,
    IDBObjectStore: fake.IDBObjectStore,
    IDBRequest: fake.IDBRequest,
    IDBTransaction: fake.IDBTransaction,
  }
  for (const [name, own] of Object.entries(classes)) vi.stubGlobal(name, own)
}

/**
 * For tests: closes every connection opened from now on when called, as a browser does that clears
 * the data. Comes after {@link stubIndexedDB}.
 */
export function watchConnections(): () => void {
  const opened: IDBDatabase[] = []
  const open = indexedDB.open.bind(indexedDB)
  indexedDB.open = (...args) => {
    const request = open(...args)
    request.addEventListener('success', () => opened.push(request.result))
    return request
  }
  return () => {
    for (const db of opened.splice(0)) {
      // @ts-expect-error Its types ask for the class of a database rather than for one.
      fake.forceCloseDatabase(db)
    }
  }
}
