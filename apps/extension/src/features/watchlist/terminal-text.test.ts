import { describe, expect, it } from 'vitest'

import type { Quote } from '@tickside/core/domain/quote'

import { blockSparkline, cellText, signedPercent } from './terminal-text'

describe('blockSparkline', () => {
  it('draws the lowest value as the lowest block and the highest as the full one', () => {
    expect(blockSparkline([1, 2, 3, 4, 5, 6, 7, 8], 8)).toBe('▁▂▃▄▅▆▇█')
    expect(blockSparkline([8, 1], 8)).toBe('█▁')
  })

  it('keeps to the width, taking the last value of each slice', () => {
    const line = blockSparkline(
      Array.from({ length: 100 }, (_, i) => i),
      8,
    )
    expect(line).toHaveLength(8)
    expect(line.at(-1)).toBe('█')
  })

  it('scales against the baseline, so a line wholly above it does not touch the floor', () => {
    expect(blockSparkline([10, 11], 8, 0)).toBe('▇█')
  })

  it('draws nothing from fewer than two values, and a flat line in the middle', () => {
    expect(blockSparkline([5], 8)).toBe('')
    expect(blockSparkline([5, 5, 5], 8)).toBe('▄▄▄')
  })
})

describe('terminal cell text', () => {
  it('writes moves as signed percents without the % sign, with an ASCII minus', () => {
    expect(signedPercent(0.0283)).toBe('+2.83')
    expect(signedPercent(-0.0021)).toBe('-0.21')
    expect(signedPercent(0)).toBe('0.00')
    expect(signedPercent(-0.00001)).toBe('0.00')
    expect(signedPercent(0.00001)).toBe('0.00')
    expect(signedPercent(null)).toBe('-')
  })

  const quote: Quote = {
    id: 'tse:2330',
    name: '台積電',
    price: 2195,
    prevClose: 2125,
    open: 2150,
    high: 2200,
    low: 2140,
    volume: 36_557,
    limitUp: null,
    limitDown: null,
    bids: [],
    asks: [],
    time: 0,
  }

  it('uses no market wording or Chinese units', () => {
    expect(cellText('price', { id: 'tse:2330', quote })).toBe('2,195')
    expect(cellText('change', { id: 'tse:2330', quote })).toBe('+3.29')
    expect(cellText('volume', { id: 'tse:2330', quote })).toBe('36.6K')
  })

  it('shows a dash for a row without a quote', () => {
    expect(cellText('price', { id: 'tse:2330' })).toBe('-')
  })
})
