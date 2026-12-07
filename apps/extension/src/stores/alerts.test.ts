import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import type { AlertDraft } from '@/domain/alerts'

import { createAlertsStore } from './alerts'
import { createWatchlistStore } from './watchlist'

beforeEach(() => {
  fakeBrowser.reset()
})

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))
const draft: AlertDraft = {
  target: { kind: 'instruments', ids: ['tse:2330'] },
  conditions: [{ metric: 'price', op: 'gte', value: 2300 }],
  repeat: 'once',
  cooldownMinutes: 10,
}

describe('alerts store', () => {
  it('stores one sync item per alert and reloads what the background records', async () => {
    const store = createAlertsStore(createWatchlistStore())
    await store.ready
    const id = store.add(draft)
    await store.flush()
    const stored = await fakeBrowser.storage.sync.get(`alert.${id}`)
    const item: unknown = stored[`alert.${id}`]
    expect(item).toMatchObject({ v: 2, id, fired: {}, enabled: true })
    expect(store.watched.value.has('tse:2330')).toBe(true)
    expect(store.activeCount('tse:2330')).toBe(1)

    // The background records a notification from another context.
    await fakeBrowser.storage.sync.set({
      [`alert.${id}`]: Object.assign({}, item, { fired: { 'tse:2330': 123 } }),
    })
    await tick()
    expect(store.find(id)!.fired).toEqual({ 'tse:2330': 123 })
    expect(store.statusOf(store.find(id)!)).toBe('spent')
    expect(store.watched.value.has('tse:2330')).toBe(false)

    store.remove(id)
    await store.flush()
    expect(await fakeBrowser.storage.sync.get(`alert.${id}`)).toEqual({})
  })

  it('converts the v1 list once and drops the old item', async () => {
    await fakeBrowser.storage.sync.set({
      alerts: {
        v: 1,
        items: [
          {
            id: 'a',
            instrumentId: 'tse:2330',
            condition: { kind: 'limit-up' },
            createdAt: 1,
            firedAt: 50,
          },
          {
            id: 'b',
            instrumentId: 'tse:2330',
            condition: { kind: 'from-the-future' },
            createdAt: 2,
            firedAt: null,
          },
        ],
      },
    })
    const store = createAlertsStore(createWatchlistStore())
    await store.ready
    expect(store.alerts.value).toMatchObject([
      { id: 'a', conditions: [{ metric: 'at-limit-up', op: 'true' }], fired: { 'tse:2330': 50 } },
    ])
    const stored = await fakeBrowser.storage.sync.get(null)
    expect(stored.alerts).toBeUndefined()
    expect(stored['alert.a']).toMatchObject({ v: 2, id: 'a' })
  })

  it('skips items it cannot read instead of dropping every alert', async () => {
    const store = createAlertsStore(createWatchlistStore())
    await store.ready
    const id = store.add(draft)
    await store.flush()
    await fakeBrowser.storage.sync.set({ 'alert.zz': { v: 3, id: 'zz' } })
    const fresh = createAlertsStore(createWatchlistStore())
    await fresh.ready
    expect(fresh.alerts.value.map((a) => a.id)).toEqual([id])
  })

  it('resolves group targets against the watchlist', async () => {
    const watchlist = createWatchlistStore()
    await watchlist.ready
    const group = watchlist.groups.value![0]!
    const store = createAlertsStore(watchlist)
    await store.ready
    store.add({ ...draft, target: { kind: 'group', groupId: group.id } })
    const member = group.items[0]!
    expect(store.covering(member)).toHaveLength(1)
    expect(store.activeCount(member)).toBe(1)
    // Group-wide alerts do not mark rows one by one.
    expect(store.watched.value.has(member)).toBe(false)
  })
})
