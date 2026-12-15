import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { DEFAULT_HOLDINGS_SETTINGS, type HoldingsState } from '@/domain/holdings'
import type { PositionTrade } from '@tickside/core/domain/position'

import { exportBackup } from './backup'
import { loadHoldings, loadHoldingsOf, saveHoldings } from './holdings-storage'

const trade: PositionTrade = {
  date: '2026-03-02',
  side: 'buy',
  shares: 1000,
  price: 580.5,
  fee: 827,
  tax: 0,
  opening: true,
  note: '期初',
}
const { opening: _, note: __, ...plainTrade } = trade
const EMPTY: HoldingsState = { settings: DEFAULT_HOLDINGS_SETTINGS, holdings: [] }

describe('holdings storage', () => {
  beforeEach(() => fakeBrowser.reset())

  it('reads back what it wrote, one item per instrument, and the settings', async () => {
    const state: HoldingsState = {
      settings: {
        fees: { discount: 0.28, minFee: 20, minFeeOddLot: 1 },
        cashDividends: 'reduce-cost',
      },
      holdings: [
        { id: 'tse:2330', trades: [trade] },
        {
          id: 'otc:00679B',
          trades: [plainTrade],
        },
      ],
    }
    await saveHoldings(state, EMPTY)
    const stored = await fakeBrowser.storage.sync.get(null)
    expect(Object.keys(stored).toSorted()).toEqual([
      'holding.otc:00679B',
      'holding.tse:2330',
      'holdings',
    ])
    const loaded = await loadHoldings()
    expect(loaded.settings).toEqual(state.settings)
    expect(loaded.holdings).toContainEqual({ id: 'tse:2330', trades: [trade] })
    // Optional fields left out are not read back as `undefined` keys.
    const plain = loaded.holdings.find((holding) => holding.id === 'otc:00679B')!.trades[0]!
    expect(Object.keys(plain)).not.toContain('opening')
  })

  it('writes only what changed and removes what was removed', async () => {
    const a = { id: 'tse:2330' as const, trades: [trade] }
    const b = { id: 'tse:2317' as const, trades: [trade] }
    await saveHoldings({ ...EMPTY, holdings: [a, b] }, EMPTY)
    await fakeBrowser.storage.sync.set({ 'holding.tse:2317': { v: 1, trades: [] } }) // another device
    await saveHoldings({ ...EMPTY, holdings: [b] }, { ...EMPTY, holdings: [a, b] })
    const stored = await fakeBrowser.storage.sync.get(null)
    expect(stored).not.toHaveProperty(['holding.tse:2330'])
    // b did not change here, so the other device's write stands; settings were never written.
    expect(stored['holding.tse:2317']).toEqual({ v: 1, trades: [] })
    expect(stored).not.toHaveProperty('holdings')
  })

  it('does not read a split with a ratio that is not positive', async () => {
    await fakeBrowser.storage.sync.set({
      'holding.tse:0050': {
        v: 1,
        trades: [trade, { date: '2026-06-18', side: 'adjust', ratio: -4 }],
      },
    })
    const loaded = await loadHoldings()
    expect(loaded.holdings).toEqual([])
    expect(loaded.unreadable).toEqual(['tse:0050'])
  })

  it('reads back a split among the trades, without empty optional fields', async () => {
    const records = [trade, { date: '2026-06-18', side: 'adjust' as const, ratio: 4 }]
    await saveHoldings({ ...EMPTY, holdings: [{ id: 'tse:0050', trades: records }] }, EMPTY)
    const loaded = await loadHoldings()
    expect(loaded.holdings).toEqual([{ id: 'tse:0050', trades: records }])
    expect(Object.keys(loaded.holdings[0]!.trades[1]!)).not.toContain('cashPerShare')
  })

  it('skips an unreadable item and defaults the settings', async () => {
    await fakeBrowser.storage.sync.set({
      'holding.tse:2330': { v: 1, trades: [trade] },
      'holding.tse:2317': { v: 9, trades: 'nope' },
      'holding.nonsense': { v: 1, trades: [] },
    })
    const loaded = await loadHoldings()
    expect(loaded.settings).toEqual(DEFAULT_HOLDINGS_SETTINGS)
    expect(loaded.holdings.map((holding) => holding.id)).toEqual(['tse:2330'])
    // Its id is kept, so nothing gets written over it (`compute/holdings` refuses changes).
    expect(loaded.unreadable).toEqual(['tse:2317'])
    expect((await loadHoldingsOf(['tse:2317', 'tse:2330'])).holdings).toHaveLength(1)
  })

  it('is part of the backup', async () => {
    await saveHoldings({ ...EMPTY, holdings: [{ id: 'tse:2330', trades: [trade] }] }, EMPTY)
    await saveHoldings(
      { ...EMPTY, settings: { ...DEFAULT_HOLDINGS_SETTINGS, cashDividends: 'reduce-cost' } },
      EMPTY,
    )
    const backup = await exportBackup('test')
    expect(Object.keys(backup.items).toSorted()).toEqual(['holding.tse:2330', 'holdings'])
  })
})
