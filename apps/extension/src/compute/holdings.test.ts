import { describe, expect, it } from 'vitest'

import type { DividendPayout } from '@tickside/core/domain/fundamentals'
import type { PositionTrade } from '@tickside/core/domain/position'
import {
  checkTrade,
  DEFAULT_HOLDINGS_SETTINGS,
  holdingBytes,
  HoldingsError,
  MAX_HOLDING_BYTES,
  MAX_HOLDINGS_BYTES,
  MAX_NOTE_LENGTH,
  type Holding,
  type HoldingsState,
} from '@/domain/holdings'

import { addTrade, removeTrade, restoreHolding, updateTrade } from './holdings'

const TODAY = '2026-12-15'
const context = { today: TODAY, payouts: [] }
const EMPTY: HoldingsState = { settings: DEFAULT_HOLDINGS_SETTINGS, holdings: [] }

const buy = (date: string, shares = 1000, price = 100): PositionTrade => ({
  date,
  side: 'buy',
  shares,
  price,
  fee: 20,
  tax: 0,
})
const sell = (date: string, shares = 1000, price = 100): PositionTrade => ({
  date,
  side: 'sell',
  shares,
  price,
  fee: 20,
  tax: 300,
})

const tradesOf = (state: HoldingsState) => state.holdings[0]?.trades

/** A buy with a full 40-character note, on a distinct date for each `n`. */
function noted(n: number): PositionTrade {
  const date = new Date(Date.UTC(2025, 0, 1 + n)).toISOString().slice(0, 10)
  return { ...buy(date), note: '備'.repeat(MAX_NOTE_LENGTH) }
}

function build(...trades: PositionTrade[]): HoldingsState {
  return trades.reduce((state, trade) => addTrade(state, 'tse:2330', trade, context), EMPTY)
}

describe('addTrade', () => {
  it('keeps trades by date, a new one after those already on its date', () => {
    const state = build(buy('2026-03-01'), buy('2026-05-01'), sell('2026-03-01', 500))
    expect(tradesOf(state)).toEqual([buy('2026-03-01'), sell('2026-03-01', 500), buy('2026-05-01')])
  })

  it('refuses a sell of more than was held then, and says how many were held', () => {
    const state = build(buy('2026-03-01'))
    expect(() => addTrade(state, 'tse:2330', sell('2026-02-01', 500), context)).toThrow(
      new HoldingsError('2026-02-01 賣出 500 股，但當時只持有 0 股'),
    )
    expect(() => addTrade(state, 'tse:2330', sell('2026-04-01', 1500), context)).toThrow(
      '2026-04-01 賣出 1,500 股，但當時只持有 1,000 股',
    )
  })

  it('lets shares from a stock dividend be sold when the payouts are given', () => {
    const payouts: DividendPayout[] = [
      {
        fiscalYear: '2025',
        period: 'FY',
        upcoming: false,
        cash: null,
        stock: { amount: 1, exDate: '2026-06-01', payDate: null },
        previousClose: null,
        cashYield: null,
      },
    ]
    const state = build(buy('2026-03-01'))
    expect(() => addTrade(state, 'tse:2330', sell('2026-07-01', 1100), context)).toThrow(
      HoldingsError,
    )
    const sold = addTrade(state, 'tse:2330', sell('2026-07-01', 1100), { ...context, payouts })
    expect(tradesOf(sold)).toHaveLength(2)
    // A stock dividend still ahead of today has not added its shares yet.
    expect(() =>
      addTrade(state, 'tse:2330', sell('2026-05-01', 1100), { today: '2026-05-01', payouts }),
    ).toThrow('2026-05-01 賣出 1,100 股，但當時只持有 1,000 股')
  })

  it('records only Taiwan-listed securities', () => {
    expect(() => addTrade(EMPTY, 'us:AAPL', buy('2026-03-01'), context)).toThrow(HoldingsError)
    expect(() => addTrade(EMPTY, 'tse:t00', buy('2026-03-01'), context)).toThrow(HoldingsError)
    expect(addTrade(EMPTY, 'otc:00679B', buy('2026-03-01'), context).holdings).toHaveLength(1)
    // Taxed by other rules (ETN, REIT): not recorded yet.
    expect(() => addTrade(EMPTY, 'tse:020020', buy('2026-03-01'), context)).toThrow(HoldingsError)
    expect(() => addTrade(EMPTY, 'tse:01001T', buy('2026-03-01'), context)).toThrow(HoldingsError)
  })

  it('refuses a trade that would overfill the holding’s sync item', () => {
    let state = EMPTY
    let added = 0
    let refusal: unknown = null
    for (; added < 200 && !refusal; added += 1) {
      try {
        state = addTrade(state, 'tse:2330', noted(added), context)
      } catch (error) {
        refusal = error
      }
    }
    expect(refusal).toEqual(new HoldingsError('這檔的交易紀錄已滿，無法再加入'))
    // About 210 bytes a trade with a full note: some 36 fit.
    expect(state.holdings[0]!.trades.length).toBeGreaterThan(30)
    expect(holdingBytes(state.holdings[0]!)).toBeLessThanOrEqual(MAX_HOLDING_BYTES)
  })

  it('refuses a new holding once all holdings would pass their share of sync', () => {
    // Holdings of 25 full-note trades (about 5.3 KB each) until 50 KB is nearly used.
    const trades = Array.from({ length: 25 }, (_, i) => noted(i))
    const holdings: Holding[] = []
    const total = () => holdings.reduce((sum, holding) => sum + holdingBytes(holding), 0)
    for (let code = 1101; total() + 5_400 < MAX_HOLDINGS_BYTES; code += 1) {
      holdings.push({ id: `tse:${code}`, trades })
    }
    const state: HoldingsState = { ...EMPTY, holdings }
    expect(() =>
      addTrade(state, 'tse:2330', { ...noted(0), note: '備'.repeat(40) }, context),
    ).not.toThrow()
    const crowded = addTrade(state, 'tse:2330', noted(0), context)
    const filler = Array.from({ length: 24 }, (_, i) => noted(i + 1))
    expect(() =>
      filler.reduce((current, trade) => addTrade(current, 'tse:2330', trade, context), crowded),
    ).toThrow('庫存的同步空間已滿，無法再加入')
  })
})

describe('updateTrade and removeTrade', () => {
  it('moves a trade whose date changed among the others', () => {
    const state = build(buy('2026-03-01'), buy('2026-04-01'), buy('2026-05-01'))
    const moved = updateTrade(state, 'tse:2330', 0, buy('2026-04-15', 2000), context)
    expect(
      tradesOf(moved)?.map((trade) => [trade.date, 'shares' in trade && trade.shares]),
    ).toEqual([
      ['2026-04-01', 1000],
      ['2026-04-15', 2000],
      ['2026-05-01', 1000],
    ])
  })

  it('refuses an edit or removal that leaves a later sell without the shares', () => {
    const state = build(buy('2026-03-01'), sell('2026-04-01'))
    expect(() => updateTrade(state, 'tse:2330', 0, buy('2026-03-01', 500), context)).toThrow(
      '2026-04-01 賣出 1,000 股，但當時只持有 500 股',
    )
    expect(() => removeTrade(state, 'tse:2330', 0, context)).toThrow(HoldingsError)
  })

  it('removing the last trade removes the holding; undo puts it back as it was', () => {
    const state = build(buy('2026-03-01'))
    const holding = state.holdings[0]!
    const empty = removeTrade(state, 'tse:2330', 0, context)
    expect(empty.holdings).toEqual([])
    expect(restoreHolding(empty, holding).holdings).toEqual([holding])
  })

  it('refuses an undo once the instrument has trades again, rather than overwrite them', () => {
    const state = build(buy('2026-03-01'))
    const removed = state.holdings[0]!
    const again = addTrade(
      removeTrade(state, 'tse:2330', 0, context),
      'tse:2330',
      buy('2026-05-01'),
      context,
    )
    expect(() => restoreHolding(again, removed)).toThrow('這檔之後又有新的紀錄，無法復原')
  })
})

const adjust = (ratio: number, cashPerShare?: number) =>
  checkTrade({ date: '2026-09-01', side: 'adjust', ratio, cashPerShare }, TODAY)

describe('splits and capital reductions', () => {
  it('lets the split shares be sold, and refuses the sale without the split', () => {
    const state = build(buy('2025-03-03', 1000, 180))
    expect(() => addTrade(state, 'tse:2330', sell('2025-07-01', 4000, 50), context)).toThrow(
      '2025-07-01 賣出 4,000 股，但當時只持有 1,000 股',
    )
    const split = addTrade(
      state,
      'tse:2330',
      { date: '2025-06-18', side: 'adjust', ratio: 4 },
      context,
    )
    expect(
      tradesOf(addTrade(split, 'tse:2330', sell('2025-07-01', 4000, 50), context)),
    ).toHaveLength(3)
  })

  it('lists a split before the trades of its day, the order it applies in', () => {
    const state = build(buy('2025-03-03', 1000, 180), sell('2025-06-18', 1000, 47.5))
    const split = addTrade(
      state,
      'tse:2330',
      { date: '2025-06-18', side: 'adjust', ratio: 4 },
      context,
    )
    expect(tradesOf(split)?.map((record) => record.side)).toEqual(['buy', 'adjust', 'sell'])
    // A trade added on that day still goes after everything on it.
    const more = addTrade(split, 'tse:2330', sell('2025-06-18', 500, 47.5), context)
    expect(tradesOf(more)?.map((record) => record.side)).toEqual(['buy', 'adjust', 'sell', 'sell'])
  })

  it('refuses to change a holding this version could not read, which it would overwrite', () => {
    const state: HoldingsState = { ...EMPTY, unreadable: ['tse:0050'] }
    expect(() => addTrade(state, 'tse:0050', buy('2026-03-01'), context)).toThrow(
      '這檔的紀錄來自較新版本的 tickside，請先更新再修改',
    )
    expect(() => restoreHolding(state, { id: 'tse:0050', trades: [buy('2026-03-01')] })).toThrow(
      HoldingsError,
    )
    expect(addTrade(state, 'tse:2330', buy('2026-03-01'), context).holdings).toHaveLength(1)
  })

  it('checks the ratio and the cash returned, and tidies the record', () => {
    expect(() => adjust(0)).toThrow('股數比例要大於 0')
    expect(() => adjust(1001)).toThrow('股數比例太大')
    expect(() => adjust(0.9, -1)).toThrow('退還的現金不能是負數')
    expect(() => adjust(1)).toThrow('股數與現金都沒有變動')
    expect(adjust(1, 2)).toEqual({ date: '2026-09-01', side: 'adjust', ratio: 1, cashPerShare: 2 })
    expect(adjust(4, 0)).toEqual({ date: '2026-09-01', side: 'adjust', ratio: 4 })
    expect(() => checkTrade({ date: '2026-12-16', side: 'adjust', ratio: 4 }, TODAY)).toThrow(
      '日期不能晚於今天',
    )
  })
})

describe('checkTrade', () => {
  it('refuses impossible dates, the future, and fields on the wrong side', () => {
    expect(() => checkTrade(buy('2026-02-30'), TODAY)).toThrow('日期格式不對')
    expect(() => checkTrade(buy('2026-13-01'), TODAY)).toThrow(new HoldingsError('日期格式不對'))
    expect(() => checkTrade(buy('2026-12-32'), TODAY)).toThrow(new HoldingsError('日期格式不對'))
    expect(() => checkTrade(buy('2026-12-16'), TODAY)).toThrow('日期不能晚於今天')
    expect(() => checkTrade({ ...buy(TODAY), shares: 1.5 }, TODAY)).toThrow('股數要是正整數')
    expect(() => checkTrade({ ...buy(TODAY), price: 0 }, TODAY)).toThrow('價格要大於 0')
    expect(() => checkTrade({ ...buy(TODAY), tax: 10 }, TODAY)).toThrow('買進沒有證交稅')
    expect(() => checkTrade({ ...sell(TODAY), opening: true }, TODAY)).toThrow('期初部位只能是買進')
    expect(() => checkTrade({ ...buy(TODAY), dayTrade: true }, TODAY)).toThrow('當沖只標在賣出')
    expect(() => checkTrade({ ...buy(TODAY), note: '字'.repeat(41) }, TODAY)).toThrow(
      '備註最多 40 字',
    )
  })

  it('trims the note and drops empty optional fields', () => {
    expect(checkTrade({ ...buy(TODAY), note: '  加碼  ' }, TODAY)).toEqual({
      ...buy(TODAY),
      note: '加碼',
    })
    expect(checkTrade({ ...buy(TODAY), note: '   ' }, TODAY)).toEqual(buy(TODAY))
  })
})
