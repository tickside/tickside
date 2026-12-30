import { describe, expect, it } from 'vitest'

import { WEEK_LENGTHS } from '../patterns/patterns'
import { readsHolderTable, screenDaysOf, sheetDaysOf, stockDatasetsOf } from './needs'

const run = (days: number) => ({ feature: 'trust-buy-run', slots: { days, times: 0 } })

const kindOf = (feature: string, slots = {}) => {
  const condition = { feature, slots }
  return [stockDatasetsOf(condition), readsHolderTable(condition)]
}

describe('what a question takes', () => {
  it('is the longest that any condition reaches back, by report', () => {
    const one = sheetDaysOf([run(3)]).get('institutional')!
    const both = sheetDaysOf([run(3), run(10), { feature: 'foreign-holding-high' }])
    expect(both.get('institutional')).toBeGreaterThan(one)
    expect([...both.keys()].toSorted()).toEqual(['institutional', 'ownership'])
    expect(sheetDaysOf([{ feature: 'above-ma' }]).size).toBe(0)
  })

  it('has closes for each day of a report, and for the one or two it may be behind', () => {
    const long = {
      within: 150,
      of: { metric: 'foreign-holding', op: '>', than: 0 },
    } as const
    const days = sheetDaysOf([long]).get('ownership')!
    expect(days).toBeGreaterThanOrEqual(150)
    expect(screenDaysOf('60m', [long])).toBe(days + 2)
  })

  it('has a year of weeks for the longest pattern of them', () => {
    expect(screenDaysOf('w', [])).toBeGreaterThan(Math.max(...WEEK_LENGTHS) * 5)
  })

  it('has days to spare for stocks that did not trade on some of them', () => {
    const plain = screenDaysOf('60m', [])
    expect(screenDaysOf('60m', [{ feature: 'above-ma', slots: { days: 240 } }])).toBe(250)
    // No fewer than the patterns take.
    expect(screenDaysOf('60m', [{ feature: 'above-ma', slots: { days: 5 } }])).toBe(plain)
    expect(screenDaysOf('w', [])).toBeGreaterThan(screenDaysOf('d', []))
  })

  it('is asked of a stock at a time only for what no table has of all of them', () => {
    expect(kindOf('brokers-buy-run')).toEqual([['brokers'], false])
    // What they have now is in the week's table; whether it is more than before is not.
    expect(kindOf('holders-high')).toEqual([[], true])
    expect(kindOf('holders-gain', { weeks: 1 })).toEqual([['holders'], false])
    expect(kindOf('holders-rising')).toEqual([['holders'], false])
    expect(kindOf('foreign-buy-run')).toEqual([[], false])
  })
})
