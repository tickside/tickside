import { describe, expect, it } from 'vitest'

import { priceDecimals, roundToTick, tickSize } from './tick'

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
