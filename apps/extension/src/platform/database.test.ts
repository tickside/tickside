import type { DBSchema } from 'idb'
import { beforeEach, describe, expect, it } from 'vitest'

import { database } from './database'
import { stubIndexedDB, watchConnections } from './fake-indexeddb'

interface Schema extends DBSchema {
  notes: { key: string; value: string }
}
/** A page of the extension of one version: a connection of its own. */
const page = (version = 1) =>
  database<Schema>('notes', version, (db) => {
    db.createObjectStore('notes')
  })

describe('database', () => {
  beforeEach(stubIndexedDB)

  it('opens again after the browser has closed it, with what was saved', async () => {
    const closeAll = watchConnections()
    const open = page()
    await (await open()).put('notes', 'kept', 'a')
    closeAll()
    await new Promise((resolve) => setTimeout(resolve))
    expect(await (await open()).get('notes', 'a')).toBe('kept')
  })

  it('makes way for a newer version in another page, which starts empty', async () => {
    const [old, newer] = [page(1), page(2)]
    await (await old()).put('notes', 'of the old shape', 'a')
    expect(await (await newer()).get('notes', 'a')).toBeUndefined()
    // The page left behind says so, rather than writing the old shape into the new one.
    await expect(old()).rejects.toThrow('version')
  })

  it('has one connection however many ask at once', async () => {
    const open = page()
    const [a, b] = await Promise.all([open(), open()])
    expect(a).toBe(b)
  })
})
