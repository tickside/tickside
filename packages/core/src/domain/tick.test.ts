import { describe, expect, it } from 'vitest'

import { limitPrices, priceDecimals, roundToTick, tickSize } from './tick'

describe('priceDecimals', () => {
  it('follows the TWSE stock tick ladder', () => {
    expect(priceDecimals('tse:2303', 9.87)).toBe(2)
    expect(priceDecimals('tse:2884', 32.45)).toBe(2)
    expect(priceDecimals('tse:2603', 97.5)).toBe(1)
    expect(priceDecimals('tse:2317', 225.5)).toBe(1)
    expect(priceDecimals('tse:2454', 3965)).toBe(0)
    expect(priceDecimals('otc:5274', 999)).toBe(0)
  })

  it('keeps cents for ETFs at any price', () => {
    expect(priceDecimals('tse:0050', 97.55)).toBe(2)
    expect(priceDecimals('tse:00631L', 312.15)).toBe(2)
  })

  it('shows whole points for TAIEX futures and two decimals for indices', () => {
    expect(priceDecimals('fut:WTX&', 41431)).toBe(0)
    expect(priceDecimals('tse:t00', 41470.31)).toBe(2)
    expect(priceDecimals('us:^IXIC', 24773)).toBe(2)
  })

  it('uses cents for US stocks and four decimals below a dollar', () => {
    expect(priceDecimals('us:NVDA', 150.57)).toBe(2)
    expect(priceDecimals('us:SNDL', 0.8123)).toBe(4)
  })
})

describe('tickSize / roundToTick', () => {
  it('follows the TWSE tick table and rounds onto it', () => {
    expect(tickSize('tse:2330', 2260)).toBe(5)
    expect(tickSize('tse:2317', 223)).toBe(0.5)
    expect(tickSize('tse:2603', 45)).toBe(0.05)
    expect(tickSize('tse:0050', 96.4)).toBe(0.05)
    expect(tickSize('fut:WTX&', 40613)).toBe(1)
    expect(roundToTick('tse:2330', 2282.6, 'up')).toBe(2285)
    expect(roundToTick('tse:2330', 2237.4, 'down')).toBe(2235)
    expect(roundToTick('tse:2317', 225.23, 'up')).toBe(225.5)
    expect(roundToTick('tse:2603', 44.56, 'down')).toBe(44.55)
    expect(roundToTick('tse:2330', 2300, 'up')).toBe(2300)
  })
})

describe('limitPrices', () => {
  // As the exchanges gave them, from the recorded quotes in tests/fixtures.
  it.each([
    ['tse:1220', 9.25, 10.15, 8.33],
    ['tse:3051', 19.15, 21.05, 17.25],
    ['tse:1101', 25, 27.5, 22.5],
    ['otc:2249', 59.9, 65.8, 54],
    ['tse:2465', 106, 116.5, 95.4],
    ['tse:3715', 148, 162.5, 133.5],
    ['tse:2330', 2310, 2540, 2080],
    ['tse:2330', 2140, 2350, 1930],
  ] as const)('%s from %d: %d and %d', (id, reference, up, down) => {
    expect(limitPrices(id, reference)).toEqual({ up, down })
  })
})
