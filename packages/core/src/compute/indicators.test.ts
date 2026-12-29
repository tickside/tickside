import { describe, expect, it } from 'vitest'

import { atr, bias, bollinger, cci, ema, kd, maDeduction, macd, obv, rsi, sma } from './indicators'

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

describe('kd', () => {
  it('smooths RSV from 50 with ⅔ / ⅓ weights', () => {
    // Window of 3; each close is the window high → RSV 100.
    const highs = [10, 11, 12, 13]
    const lows = [9, 10, 11, 12]
    const closes = [10, 11, 12, 13]
    const { k, d } = kd(highs, lows, closes, 3)
    expect(k.slice(0, 2)).toEqual([null, null])
    expect(k[2]).toBeCloseTo(50 * (2 / 3) + 100 / 3, 10) // 66.67
    expect(d[2]).toBeCloseTo(50 * (2 / 3) + k[2]! / 3, 10) // 55.56
    expect(k[3]).toBeCloseTo(k[2]! * (2 / 3) + 100 / 3, 10)
  })

  it('treats a flat window as RSV 50 and stays within 0–100', () => {
    const flat = kd([5, 5, 5], [5, 5, 5], [5, 5, 5], 3)
    expect(flat.k[2]).toBeCloseTo(50, 10)
    const swings = kd([10, 12, 9, 15, 8], [8, 9, 7, 9, 6], [9, 11, 8, 14, 6], 3)
    const values = [...swings.k, ...swings.d].filter((value) => value !== null)
    expect(values).toHaveLength(6)
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...values)).toBeLessThanOrEqual(100)
  })
})

describe('macd', () => {
  it('is zero for a flat series', () => {
    const closes = Array.from({ length: 40 }, () => 100)
    const { dif, macd: signal, osc } = macd(closes)
    expect(dif.at(-1)).toBeCloseTo(0, 10)
    expect(signal.at(-1)).toBeCloseTo(0, 10)
    expect(osc.at(-1)).toBeCloseTo(0, 10)
  })

  it('builds DIF from the two EMAs and MACD as the EMA of DIF', () => {
    const closes = Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i / 3) * 5 + i * 0.2)
    const { dif, macd: signal, osc } = macd(closes, 12, 26, 9)
    expect(dif[24]).toBeNull()
    expect(dif[25]).toBeCloseTo(ema(closes, 12)[25]! - ema(closes, 26)[25]!, 10)
    const difTail = dif.slice(25).map((value) => value!)
    expect(signal[25 + 8]).toBeCloseTo(ema(difTail, 9)[8]!, 10)
    expect(signal[25 + 7]).toBeNull()
    expect(osc.at(-1)).toBeCloseTo(dif.at(-1)! - signal.at(-1)!, 10)
    // A rising trend keeps the fast average above the slow one.
    expect(dif.at(-1)!).toBeGreaterThan(0)
  })
})

describe('rsi', () => {
  it('matches a hand-computed Wilder RSI', () => {
    // Changes: +2, −1, +1, −2 with period 2.
    const out = rsi([10, 12, 11, 12, 10], 2)
    expect(out.slice(0, 2)).toEqual([null, null])
    // First: avg gain 1, avg loss 0.5 → RS 2 → 66.67
    expect(out[2]).toBeCloseTo(100 - 100 / 3, 10)
    // Then gain (1·1 + 1)/2 = 1, loss (0.5·1 + 0)/2 = 0.25 → RS 4 → 80
    expect(out[3]).toBeCloseTo(80, 10)
    // Then gain 0.5, loss (0.25 + 2)/2 = 1.125 → RS 0.444 → 30.77
    expect(out[4]).toBeCloseTo(100 - 100 / (1 + 0.5 / 1.125), 10)
  })

  it('is 100 without losses', () => {
    expect(rsi([1, 2, 3, 4], 3).at(-1)).toBe(100)
  })
})

describe('bollinger', () => {
  it('spans two population standard deviations around the SMA', () => {
    const { mid, upper, lower } = bollinger([1, 2, 3, 4, 5], 5, 2)
    expect(mid[4]).toBe(3)
    expect(upper[4]).toBeCloseTo(3 + 2 * Math.SQRT2, 10)
    expect(lower[4]).toBeCloseTo(3 - 2 * Math.SQRT2, 10)
    expect(upper[3]).toBeNull()
  })
})

describe('atr', () => {
  it("uses the gap from the previous close when it exceeds the bar's range", () => {
    // Bar 2 gaps up from 10 to a 14–15 range: true range is 15 − 10 = 5, not 1.
    const highs = [11, 11, 15, 16]
    const lows = [9, 9, 14, 14]
    const closes = [10, 10, 15, 15]
    const result = atr(highs, lows, closes, 2)
    expect(result.slice(0, 2)).toEqual([null, null])
    expect(result[2]).toBe((2 + 5) / 2) // TR1 = 11 − 9, TR2 = 15 − 10
    expect(result[3]).toBe((3.5 * 1 + 2) / 2) // Wilder: (prev × (n − 1) + TR3) / n, TR3 = 16 − 14
  })
})

describe('obv', () => {
  it('adds volume on up days, subtracts on down days, ignores flat days', () => {
    expect(obv([10, 11, 10, 10, 12], [5, 100, 30, 70, 20])).toEqual([0, 100, 70, 70, 90])
  })
})

describe('bias', () => {
  it('is the ratio of the close to its moving average, minus one', () => {
    const result = bias([10, 10, 13], 3)
    expect(result.slice(0, 2)).toEqual([null, null])
    expect(result[2]).toBeCloseTo(13 / 11 - 1, 12)
  })
})

describe('cci', () => {
  it('is the distance from the average against the usual one', () => {
    // Typical prices 1, 2 and 6: 3 on average, 2 away from it on average.
    expect(cci([2, 2, 9], [0, 1, 3], [1, 3, 6], 3)).toEqual([null, null, expect.closeTo(100, 9)])
  })
  it('is 0 where the price does not move, rather than whatever is left of rounding', () => {
    const still = Array.from({ length: 20 }, () => 33.35)
    expect(cci(still, still, still, 14).at(-1)).toBe(0)
  })
})
