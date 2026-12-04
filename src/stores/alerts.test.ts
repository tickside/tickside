import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { createAlertsStore } from './alerts'

beforeEach(() => {
  fakeBrowser.reset()
})

describe('alerts store', () => {
  it('persists alerts to sync and reloads fired state written by the background', async () => {
    const store = createAlertsStore()
    await store.ready
    store.add('tse:2330', { kind: 'price-above', price: 2300 })
    await store.flush()
    expect((await fakeBrowser.storage.sync.get('alerts')).alerts).toMatchObject({
      v: 1,
      items: [{ instrumentId: 'tse:2330', firedAt: null }],
    })
    expect(store.watched.value.has('tse:2330')).toBe(true)

    // The background marks it fired from another context.
    const item = store.alerts.value[0]!
    await fakeBrowser.storage.sync.set({ alerts: { v: 1, items: [{ ...item, firedAt: 123 }] } })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(store.alerts.value[0]!.firedAt).toBe(123)
    expect(store.watched.value.has('tse:2330')).toBe(false)
  })

  it('skips entries it cannot read instead of dropping the whole list', async () => {
    await fakeBrowser.storage.sync.set({
      alerts: {
        v: 1,
        items: [
          {
            id: 'a',
            instrumentId: 'tse:2330',
            condition: { kind: 'limit-up' },
            createdAt: 1,
            firedAt: null,
          },
          {
            id: 'b',
            instrumentId: 'tse:2330',
            condition: { kind: 'from-the-future' },
            createdAt: 1,
            firedAt: null,
          },
        ],
      },
    })
    const store = createAlertsStore()
    await store.ready
    expect(store.alerts.value.map((a) => a.id)).toEqual(['a'])
  })
})
