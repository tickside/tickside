import { afterEach, beforeAll, describe, expect, it } from 'vitest'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { PositionRecord, PositionTrade } from '@tickside/core/domain/position'
import { useHoldings } from '@/stores/holdings'
import { currentToast, dismissToast } from '@/ui/toast/toast'

import { attempt, removeHoldingWithUndo, removeTradeWithUndo } from './holding-actions'

const store = useHoldings()
const ID = 'tse:2330' as InstrumentId
const context = { today: '2026-12-15', payouts: [] }
const trade = (
  date: string,
  side: 'buy' | 'sell',
  shares: number,
  note?: string,
): PositionTrade => ({
  date,
  side,
  shares,
  price: 100,
  fee: 20,
  tax: side === 'sell' ? 30 : 0,
  ...(note ? { note } : {}),
})

const undo = () => {
  const action = currentToast.value?.action
  expect(action?.label).toBe('復原')
  action!.run()
}

/** Puts the holding back to these trades, through the store's own rules. */
function reset(trades: PositionRecord[]) {
  if (store.holdingOf(ID)) store.removeHolding(ID)
  for (const t of trades) store.addTrade(ID, t, context)
}

beforeAll(() => store.ready)
afterEach(dismissToast)

describe('removeTradeWithUndo', () => {
  // Same-day trades keep their order: the morning buy comes before the afternoon sell.
  const day = [
    trade('2026-12-01', 'buy', 1000, 'a'),
    trade('2026-12-10', 'buy', 1000, 'morning'),
    trade('2026-12-10', 'sell', 500, 'afternoon'),
  ]

  it('puts the trade back in its place among same-day trades', () => {
    reset(day)
    expect(removeTradeWithUndo(store, ID, 1, context)).toBe(true)
    expect(store.holdingOf(ID)!.trades.map((t) => t.note)).toEqual(['a', 'afternoon'])
    undo()
    // Re-adding would have put it after the other trades of its day; the undo keeps the order.
    expect(store.holdingOf(ID)!.trades).toEqual(day)
  })

  it('refuses a removal that leaves a later sell short, and changes nothing', () => {
    const short = [trade('2026-12-01', 'buy', 1000), trade('2026-12-10', 'sell', 1000)]
    reset(short)
    expect(removeTradeWithUndo(store, ID, 0, context)).toBe(false)
    expect(currentToast.value).toMatchObject({ tone: 'warning' })
    expect(currentToast.value?.message).toContain('只持有 0 股')
    expect(store.holdingOf(ID)!.trades).toEqual(short)
  })

  it('brings back a holding whose only trade was removed', () => {
    reset([trade('2026-12-01', 'buy', 1000)])
    removeTradeWithUndo(store, ID, 0, context)
    expect(store.holdingOf(ID)).toBeUndefined()
    expect(currentToast.value?.message).toBe('已刪除這筆交易，這檔已沒有紀錄')
    undo()
    expect(store.holdingOf(ID)!.trades).toHaveLength(1)
  })

  it('does not undo over a change made since', () => {
    reset(day)
    removeTradeWithUndo(store, ID, 0, context)
    expect(store.holdingOf(ID)!.trades).toHaveLength(2)
    const action = currentToast.value!.action!
    store.addTrade(ID, trade('2026-12-12', 'buy', 2000, 'later'), context)
    action.run()
    expect(currentToast.value).toMatchObject({
      tone: 'warning',
      message: '這檔之後又有變動，無法復原',
    })
    expect(store.holdingOf(ID)!.trades.map((t) => t.note)).toEqual([
      'morning',
      'afternoon',
      'later',
    ])
  })
})

describe('removeTradeWithUndo: splits (ADR 0020「分割與減資」)', () => {
  const split: PositionRecord = { date: '2026-12-05', side: 'adjust', ratio: 4 }

  it('removes a split, says so, and puts it back in its place', () => {
    const records = [trade('2026-12-01', 'buy', 1000), split, trade('2026-12-08', 'buy', 500)]
    reset(records)
    expect(removeTradeWithUndo(store, ID, 1, context)).toBe(true)
    expect(currentToast.value?.message).toBe('已刪除這筆分割／減資')
    expect(store.holdingOf(ID)!.trades.some((r) => r.side === 'adjust')).toBe(false)
    undo()
    expect(store.holdingOf(ID)!.trades).toEqual(records)
  })

  it('refuses to remove a split a later sell of the new shares depends on', () => {
    // 1 張 became 4 張, and 4 張 were sold: without the split there was only 1 張 to sell.
    const records = [trade('2026-12-01', 'buy', 1000), split, trade('2026-12-08', 'sell', 4000)]
    reset(records)
    expect(removeTradeWithUndo(store, ID, 1, context)).toBe(false)
    expect(currentToast.value).toMatchObject({ tone: 'warning' })
    expect(store.holdingOf(ID)!.trades).toEqual(records)
  })
})

describe('removeHoldingWithUndo', () => {
  it('removes every trade and restores them', () => {
    reset([trade('2026-12-01', 'buy', 1000), trade('2026-12-02', 'buy', 500)])
    removeHoldingWithUndo(store, ID, '台積電')
    expect(store.holdingOf(ID)).toBeUndefined()
    expect(currentToast.value?.message).toBe('已刪除台積電的全部紀錄')
    undo()
    expect(store.holdingOf(ID)!.trades).toHaveLength(2)
  })

  it('shows the store’s refusal when the instrument has trades again', () => {
    reset([trade('2026-12-01', 'buy', 1000)])
    removeHoldingWithUndo(store, ID, '台積電')
    const action = currentToast.value!.action!
    store.addTrade(ID, trade('2026-12-05', 'buy', 100), context)
    action.run()
    expect(currentToast.value).toMatchObject({
      tone: 'warning',
      message: '這檔之後又有新的紀錄，無法復原',
    })
    expect(store.holdingOf(ID)!.trades).toHaveLength(1)
  })
})

describe('attempt', () => {
  it('lets errors other than broken rules through', () => {
    expect(() =>
      attempt(() => {
        throw new TypeError('bug')
      }),
    ).toThrow(TypeError)
  })
})
