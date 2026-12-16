import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { DEFAULT_GROUPS } from '@/domain/watchlist'

import { createWatchlistStore } from './watchlist'

/** Lets storage change events (dispatched asynchronously by the fake) reach listeners. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
/** The seeded group's id: random, so it never lands on another computer's group (ADR 0021). */
const seededId = (store: ReturnType<typeof createWatchlistStore>) => store.groups.value![0]!.id

beforeEach(() => {
  fakeBrowser.reset()
})

describe('first run', () => {
  it('seeds and persists the default groups', async () => {
    const store = createWatchlistStore()
    await store.ready
    expect(store.groups.value?.map((g) => g.name)).toEqual(DEFAULT_GROUPS.map((g) => g.name))
    const id = seededId(store)
    expect(id).not.toBe('default')
    expect(store.activeGroup.value?.id).toBe(id)
    const stored = await fakeBrowser.storage.sync.get(null)
    expect(stored['watchlist.index']).toEqual({ v: 1, order: [id] })
    expect(stored[`watchlist.group.${id}`]).toMatchObject({
      v: 1,
      items: DEFAULT_GROUPS[0]!.items,
    })
  })
})

describe('mutations', () => {
  it('writes only the changed group, also after its own write came back as a change', async () => {
    const store = createWatchlistStore()
    await store.ready
    const second = store.createGroup('美股')
    await store.flush()
    await settle()
    const set = vi.spyOn(fakeBrowser.storage.sync, 'set')

    store.add('us:AAPL', second)
    await store.flush()
    await settle() // reloaded from this page's own write
    store.add('us:MSFT', second)
    await store.flush()

    // Rewriting the default group would put this page's copy over another device's newer one.
    expect(set.mock.calls.map(([items]) => Object.keys(items))).toEqual([
      [`watchlist.group.${second}`],
      [`watchlist.group.${second}`],
    ])
  })

  it('updates memory immediately and writes only the changed group on flush', async () => {
    const store = createWatchlistStore()
    await store.ready
    const second = store.createGroup('美股')
    store.add('us:AAPL')
    expect(store.activeGroup.value).toMatchObject({ id: second, items: ['us:AAPL'] })
    await store.flush()

    const stored = await fakeBrowser.storage.sync.get(null)
    expect(stored['watchlist.index']).toEqual({ v: 1, order: [seededId(store), second] })
    expect(stored[`watchlist.group.${second}`]).toEqual({ v: 1, name: '美股', items: ['us:AAPL'] })
    expect((await fakeBrowser.storage.local.get('ui')).ui).toMatchObject({
      v: 1,
      activeGroupId: second,
      watchlistSort: null,
    })
  })

  it('moves an instrument between groups in one persisted update', async () => {
    const store = createWatchlistStore()
    await store.ready
    const second = store.createGroup('半導體')
    store.setActiveGroup(seededId(store))
    store.transfer('tse:2454', second, { move: true })
    await store.flush()
    const stored = await fakeBrowser.storage.sync.get(null)
    expect(stored[`watchlist.group.${seededId(store)}`]).toMatchObject({
      items: DEFAULT_GROUPS[0]!.items.filter((id) => id !== 'tse:2454'),
    })
    expect(stored[`watchlist.group.${second}`]).toMatchObject({ items: ['tse:2454'] })
  })

  it('removes a deleted group from storage but never deletes the last one', async () => {
    const store = createWatchlistStore()
    await store.ready
    const second = store.createGroup('臨時')
    await store.flush()
    store.deleteGroup(second)
    await store.flush()
    expect(Object.keys(await fakeBrowser.storage.sync.get(null)).toSorted()).toEqual([
      `watchlist.group.${seededId(store)}`,
      'watchlist.index',
    ])
    expect(() => store.deleteGroup(seededId(store))).toThrow('至少要保留一個群組')
  })

  it('reloads with the same data in a fresh page', async () => {
    const first = createWatchlistStore()
    await first.ready
    first.move(0, 2)
    await first.flush()

    const second = createWatchlistStore()
    await second.ready
    expect(second.groups.value).toEqual(first.groups.value)
  })
})

describe('changes from other pages or devices', () => {
  it('adopts an external change when there are no local edits', async () => {
    const store = createWatchlistStore()
    await store.ready
    await fakeBrowser.storage.sync.set({
      [`watchlist.group.${seededId(store)}`]: { v: 1, name: '自選', items: ['otc:6488'] },
    })
    await settle()
    await settle()
    expect(store.activeGroup.value?.items).toEqual(['otc:6488'])
  })

  it('does not let an external change overwrite an unsaved local edit', async () => {
    const store = createWatchlistStore()
    await store.ready
    store.add('us:AAPL') // pending, not yet flushed
    await fakeBrowser.storage.sync.set({
      [`watchlist.group.${seededId(store)}`]: { v: 1, name: '自選', items: ['otc:6488'] },
    })
    await settle()
    expect(store.activeGroup.value?.items).toContain('us:AAPL')
  })

  it('skips corrupt entries instead of failing the whole list', async () => {
    await fakeBrowser.storage.sync.set({
      'watchlist.index': { v: 1, order: ['a', 'b'] },
      'watchlist.group.a': { v: 1, name: 'A', items: ['tse:2330', 'garbage'] },
      'watchlist.group.b': { v: 99 },
    })
    const store = createWatchlistStore()
    await store.ready
    expect(store.groups.value).toEqual([{ id: 'a', name: 'A', items: ['tse:2330'] }])
  })
})
