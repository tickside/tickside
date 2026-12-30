import { openDB, type DBSchema, type IDBPDatabase } from 'idb'

/**
 * An IndexedDB database of what can be fetched again, one connection for the page, opened on first
 * use. A change of shape bumps `version` and starts empty: `create` makes the stores anew. What
 * takes long to fetch again has a database to itself, so that a change elsewhere never empties it.
 *
 * To know that something was written, wait for the transaction's `done` as `db.put` does: a full
 * disk fails at the commit, not at the request.
 */
export function database<Schema extends DBSchema>(
  name: string,
  version: number,
  create: (db: IDBPDatabase<Schema>) => void,
): () => Promise<IDBPDatabase<Schema>> {
  let opened: Promise<IDBPDatabase<Schema>> | undefined
  return () => {
    if (opened) return opened
    const own = (async () =>
      openDB<Schema>(name, version, {
        upgrade(db) {
          for (const store of Array.from(db.objectStoreNames)) db.deleteObjectStore(store)
          create(db)
        },
        // Another page runs a newer version, or wants it gone: let go.
        blocking(_current, _blocked, event) {
          forget()
          if (event.target instanceof IDBDatabase) event.target.close()
        },
        // The browser closed it, as when it clears the data.
        terminated: () => forget(),
      }))()
    // The next use opens it again.
    const forget = () => {
      if (opened === own) opened = undefined
    }
    own.catch(forget)
    opened = own
    return own
  }
}
