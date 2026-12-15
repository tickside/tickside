import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import type { PositionTrade } from '@tickside/core/domain/position'

import { createHoldingsStore } from './holdings'

/** Lets storage change events (dispatched asynchronously by the fake) reach listeners. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

const buy = (date: string): PositionTrade => ({
  date,
  side: 'buy',
  shares: 1000,
  price: 100,
  fee: 142,
  tax: 0,
})
const context = { today: '2026-12-15', payouts: [] }

beforeEach(() => fakeBrowser.reset())

describe('holdings store', () => {
  it('writes only the holding it changed, also after its own write came back as a change', async () => {
    await fakeBrowser.storage.sync.set({
      'holding.tse:2330': { v: 1, trades: [buy('2026-03-02')] },
      'holding.tse:2881': { v: 1, trades: [buy('2026-03-02')] },
    })
    const store = createHoldingsStore()
    await store.ready
    const set = vi.spyOn(fakeBrowser.storage.sync, 'set')

    store.addTrade('tse:2330', buy('2026-04-01'), context)
    await store.flush()
    await settle() // the page's own write is reported back, and the state reloaded
    store.addTrade('tse:2330', buy('2026-05-04'), context)
    await store.flush()

    // Rewriting 2881 here would put back this page's copy over another device's newer one.
    expect(set.mock.calls.map(([items]) => Object.keys(items))).toEqual([
      ['holding.tse:2330'],
      ['holding.tse:2330'],
    ])
    expect(store.holdingOf('tse:2330')?.trades).toHaveLength(3)
  })

  it('reads nothing and writes nothing until a trade is recorded', async () => {
    const store = createHoldingsStore()
    await store.ready
    expect(store.holdings.value).toEqual([])
    await store.flush()
    expect(await fakeBrowser.storage.sync.get(null)).toEqual({})
  })
})
