import { describe, expect, it } from 'vitest'

import { screenDaysOf, sheetDaysOf } from './needs'

const run = (days: number) => ({ feature: 'trust-buy-run', slots: { days, times: 0 } })

describe('what a question takes', () => {
  it('is the longest that any condition reaches back, by report', () => {
    const one = sheetDaysOf([run(3)]).get('institutional')!
    const both = sheetDaysOf([run(3), run(10), { feature: 'foreign-holding-high' }])
    expect(both.get('institutional')).toBeGreaterThan(one)
    expect([...both.keys()].toSorted()).toEqual(['institutional', 'ownership'])
    expect(sheetDaysOf([{ feature: 'above-ma' }]).size).toBe(0)
  })

  it('has days to spare for stocks that did not trade on some of them', () => {
    const plain = screenDaysOf('60m', [])
    expect(screenDaysOf('60m', [{ feature: 'above-ma', slots: { days: 240 } }])).toBe(250)
    // No fewer than the patterns take.
    expect(screenDaysOf('60m', [{ feature: 'above-ma', slots: { days: 5 } }])).toBe(plain)
    expect(screenDaysOf('w', [])).toBeGreaterThan(screenDaysOf('d', []))
  })
})
