import { describe, expect, it } from 'vitest'

import { formatCompact, formatPercent, formatPrice, formatSigned, trendClass } from './format'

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

  it('compacts large counts into 萬 and 億', () => {
    expect(formatCompact(8681)).toBe('8,681')
    expect(formatCompact(23_681)).toBe('2.4萬')
    expect(formatCompact(1_003_743_000)).toBe('10億')
  })

  it('maps moves to semantic colour classes', () => {
    expect(trendClass(1)).toBe('text-up')
    expect(trendClass(-1)).toBe('text-down')
    expect(trendClass(0)).toBe('text-flat')
  })
})
