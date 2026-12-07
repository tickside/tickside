import { describe, expect, it } from 'vitest'

import {
  formatChangeOf,
  formatCompact,
  formatPercent,
  formatPrice,
  formatPriceOf,
  formatSigned,
  trendClass,
} from './format'

describe('format', () => {
  it('formats prices with two decimals and a dash for missing values', () => {
    expect(formatPrice(2315)).toBe('2,315.00')
    expect(formatPrice(null)).toBe('—')
  })

  it('signs moves with a real minus sign', () => {
    expect(formatSigned(5)).toBe('+5.00')
    expect(formatSigned(-3.2)).toBe('−3.20')
    expect(formatSigned(0)).toBe('0.00')
    expect(formatPercent(0.0192)).toBe('+1.92%')
  })

  it('uses the instrument tick size for prices and changes', () => {
    expect(formatPriceOf('tse:2330', 2275)).toBe('2,275')
    expect(formatPriceOf('fut:WTX&', 41431)).toBe('41,431')
    expect(formatPriceOf('tse:0050', 97.55)).toBe('97.55')
    expect(formatChangeOf('tse:2330', -40, 2315)).toBe('−40')
    // 99.5 → 100.5 crosses into a coarser tick: keep the finer decimals of the two.
    expect(formatChangeOf('tse:2603', 1, 99.5)).toBe('+1.0')
    expect(formatChangeOf('tse:2317', -2.5, 228)).toBe('−2.5')
    expect(formatSigned(-1234.5)).toBe('−1,234.50')
  })

  it('compacts large counts into 萬 and 億', () => {
    expect(formatCompact(8681)).toBe('8,681')
    expect(formatCompact(23_681)).toBe('2.4萬')
    expect(formatCompact(1_003_743_000)).toBe('10億')
    expect(formatCompact(3.636e12)).toBe('3.6兆')
  })

  it('maps moves to semantic colour classes', () => {
    expect(trendClass(1)).toBe('text-up')
    expect(trendClass(-1)).toBe('text-down')
    expect(trendClass(0)).toBe('text-flat')
  })
})
