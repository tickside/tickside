import { describe, expect, it } from 'vitest'

import type { DividendPayout } from '@tickside/core/domain/fundamentals'
import type {
  PositionAdjustment,
  PositionRecord,
  PositionTrade,
} from '@tickside/core/domain/position'

import {
  adjustmentEffect,
  adjustmentName,
  adjustmentOf,
  adjustmentProblem,
  cashPerShareFrom,
  ratioFrom,
  ratioText,
} from './adjustment-form'

const buy = (date: string, shares: number, price: number): PositionTrade => ({
  date,
  side: 'buy',
  shares,
  price,
  fee: 0,
  tax: 0,
})
const sell = (date: string, shares: number, price: number): PositionTrade => ({
  date,
  side: 'sell',
  shares,
  price,
  fee: 0,
  tax: 0,
})
const split = (date: string, ratio: number, cashPerShare?: number): PositionAdjustment => ({
  date,
  side: 'adjust',
  ratio,
  ...(cashPerShare ? { cashPerShare } : {}),
})
/** A stock dividend of `perShare` NT$ of par value (10 is one new share per share). */
const stockDividend = (exDate: string, perShare: number): DividendPayout => ({
  fiscalYear: '2025',
  period: 'FY',
  upcoming: false,
  cash: null,
  stock: { amount: perShare, exDate, payDate: null },
  previousClose: null,
  cashYield: null,
})
const options = { payouts: [] as DividendPayout[], cashDividends: 'income' as const }

describe('the fields', () => {
  it('reads the ratio as a positive number, and the cash as optional', () => {
    expect(ratioFrom('4')).toBe(4)
    expect(ratioFrom(' 0.85 ')).toBe(0.85)
    expect(ratioFrom('')).toBeNull()
    expect(ratioFrom('0')).toBeNull()
    expect(ratioFrom('-2')).toBeNull()
    expect(ratioFrom('1:4')).toBeNull()
    expect(cashPerShareFrom('')).toBe(0)
    expect(cashPerShareFrom('1,000')).toBe(1000)
    expect(cashPerShareFrom('-1')).toBeNull()
    expect(cashPerShareFrom('abc')).toBeNull()
  })

  it('says what is wrong in the form’s words, before the store would refuse it', () => {
    expect(adjustmentProblem('', '')).toBe('還沒有填每 1 股變成幾股。')
    expect(adjustmentProblem('0', '')).toContain('大於 0')
    expect(adjustmentProblem('1001', '')).toContain('最多')
    expect(adjustmentProblem('0.85', '-1')).toContain('0 以上')
    expect(adjustmentProblem('1', '')).toBe('股數與現金都沒有變動。')
    // A cash-only reduction is a change.
    expect(adjustmentProblem('1', '2')).toBeNull()
    expect(adjustmentProblem('4', '')).toBeNull()
  })

  it('saves the cash only when there is some, and the note trimmed', () => {
    expect(adjustmentOf({ date: '2025-06-18', ratio: 4, cashPerShare: 0, note: '  ' })).toEqual({
      date: '2025-06-18',
      side: 'adjust',
      ratio: 4,
    })
    expect(
      adjustmentOf({ date: '2025-06-18', ratio: 0.85, cashPerShare: 1.5, note: ' 減資 ' }),
    ).toEqual({ date: '2025-06-18', side: 'adjust', ratio: 0.85, cashPerShare: 1.5, note: '減資' })
  })

  it('names it by what the shares do, and writes the ratio without float noise', () => {
    expect(adjustmentName({ ratio: 4 })).toBe('分割')
    expect(adjustmentName({ ratio: 0.85 })).toBe('減資')
    expect(adjustmentName({ ratio: 1 })).toBe('減資')
    expect(ratioText(0.1 + 0.2)).toBe('0.3')
    expect(ratioText(4)).toBe('4')
  })
})

describe('adjustmentEffect', () => {
  it('splits the shares held and keeps the cost (1 張 → 4 張, average 180 → 45)', () => {
    const effect = adjustmentEffect([buy('2025-03-03', 1000, 180)], split('2025-06-18', 4), options)
    expect(effect).toEqual({
      state: 'applied',
      sharesBefore: 1000,
      sharesAfter: 4000,
      costBefore: 180_000,
      costAfter: 180_000,
      cashReturned: 0,
    })
  })

  it('takes the cash returned off the cost, per old share', () => {
    const effect = adjustmentEffect(
      [buy('2025-03-03', 1000, 180)],
      split('2025-06-18', 0.85, 2),
      options,
    )
    expect(effect).toMatchObject({
      sharesBefore: 1000,
      sharesAfter: 850,
      cashReturned: 2000,
      costBefore: 180_000,
      costAfter: 178_000,
    })
  })

  it('leaves out trades of its own day (in new shares) but counts that day’s dividends', () => {
    const records: PositionRecord[] = [
      buy('2025-03-03', 1000, 180),
      // Bought on the day the new shares trade: already new shares.
      buy('2025-06-18', 500, 45),
    ]
    // A stock dividend going ex that same morning comes first (core's order); a later one is not
    // yet in the shares the split applies to.
    const payouts = [stockDividend('2025-06-18', 1), stockDividend('2025-09-01', 1)]
    const effect = adjustmentEffect(records, split('2025-06-18', 4), { ...options, payouts })
    expect(effect).toMatchObject({ sharesBefore: 1100, sharesAfter: 4400 })
  })

  it('previews the record being edited in place of itself, after earlier ones', () => {
    const records: PositionRecord[] = [
      buy('2024-01-02', 1000, 100),
      split('2024-06-03', 2),
      split('2025-06-18', 4),
    ]
    // Editing the 2025 split to 1 拆 3: the 2024 split stays, the old 2025 one does not count.
    const effect = adjustmentEffect(records, split('2025-06-18', 3), { ...options, except: 2 })
    expect(effect).toMatchObject({ sharesBefore: 2000, sharesAfter: 6000 })
  })

  it('counts another adjustment on the same day ahead of it, as replay does', () => {
    const records = [buy('2025-03-03', 1000, 180), split('2025-06-18', 2)]
    // A new one goes after the day's first: 2000 → 4000.
    const added = adjustmentEffect(records, split('2025-06-18', 2), options)
    expect(added).toMatchObject({ sharesBefore: 2000, sharesAfter: 4000 })
    // Editing the first one: the second is after it, not before.
    const both = [...records, split('2025-06-18', 2)]
    const edited = adjustmentEffect(both, split('2025-06-18', 3), { ...options, except: 1 })
    expect(edited).toMatchObject({ sharesBefore: 1000, sharesAfter: 3000 })
    const second = adjustmentEffect(both, split('2025-06-18', 3), { ...options, except: 2 })
    expect(second).toMatchObject({ sharesBefore: 2000, sharesAfter: 6000 })
  })

  it('says when nothing was held then, and when the records before it do not add up', () => {
    expect(
      adjustmentEffect(
        [buy('2025-01-02', 1000, 100), sell('2025-02-03', 1000, 110)],
        split('2025-06-18', 4),
        options,
      ),
    ).toEqual({ state: 'none' })
    expect(adjustmentEffect([], split('2025-06-18', 4), options)).toEqual({ state: 'none' })
    expect(
      adjustmentEffect(
        [buy('2025-01-02', 1000, 100), sell('2025-02-03', 2000, 110)],
        split('2025-06-18', 4),
        options,
      ),
    ).toEqual({ state: 'unknown' })
  })
})
