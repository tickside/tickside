import { describe, expect, it } from 'vitest'

import { ema, maDeduction, sma } from './indicators'

describe('sma', () => {
  it('averages the trailing window and is null before it fills', () => {
    expect(sma([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4])
  })

  it('handles a period longer than the data', () => {
    expect(sma([1, 2], 5)).toEqual([null, null])
  })

  it('rejects non-positive periods', () => {
    expect(() => sma([1], 0)).toThrow(RangeError)
  })
})

describe('ema', () => {
  it('seeds with the SMA and weights recent values by 2/(n+1)', () => {
    const out = ema([2, 4, 6, 8], 3)
    expect(out.slice(0, 2)).toEqual([null, null])
    expect(out[2]).toBe(4) // SMA of 2, 4, 6
    expect(out[3]).toBe(6) // 8 * 0.5 + 4 * 0.5
  })
})

describe('maDeduction', () => {
  it('returns the value that drops out of the window on the next bar', () => {
    // MA3 of [1,2,3,4,5] uses 3,4,5; the next bar drops 3.
    expect(maDeduction([1, 2, 3, 4, 5], 3)).toBe(3)
    expect(maDeduction([1, 2], 3)).toBeNull()
  })

  it('agrees with sma: the average rises exactly when the next close beats the deduction', () => {
    const closes = [10, 12, 11, 13, 12]
    const deduction = maDeduction(closes, 3)!
    const before = sma(closes, 3).at(-1)!
    expect(sma([...closes, deduction + 1], 3).at(-1)!).toBeGreaterThan(before)
    expect(sma([...closes, deduction - 1], 3).at(-1)!).toBeLessThan(before)
  })
})
