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

  it('refuses post-close chip conditions beside quote or K-line ones, which could never hold', async () => {
    const store = createAlertsStore(createWatchlistStore())
    await store.ready
    const foreign = { metric: 'foreign-net', op: 'gte', value: 1000 } as const
    const margin = { metric: 'margin-change', op: 'gte', value: 500 } as const
    const rsi = { metric: 'rsi', op: 'lte', value: 30, params: { period: 14 } } as const
    expect(() => store.add({ ...draft, conditions: [foreign, draft.conditions[0]!] })).toThrow(
      '只能和籌碼條件',
    )
    expect(() => store.add({ ...draft, conditions: [rsi, foreign] })).toThrow('只能和籌碼條件')
    // Chips with chips, and quote with K-line, are fine.
    expect(store.add({ ...draft, conditions: [foreign, margin] })).toBeTruthy()
    const id = store.add({ ...draft, conditions: [draft.conditions[0]!, rsi] })
    expect(() => store.update(id, { ...draft, conditions: [margin, rsi] })).toThrow(
      '只能和籌碼條件',
    )
    expect(store.alerts.value).toHaveLength(2)
  })
})
