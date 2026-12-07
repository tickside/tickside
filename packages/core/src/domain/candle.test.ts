import { describe, expect, it } from 'vitest'

import { periodKey } from './candle'

describe('periodKey', () => {
  it('maps every day of a week to its Monday, across a month end', () => {
    for (const day of ['2026-11-30', '2026-12-02', '2026-12-04', '2026-12-06']) {
      expect(periodKey(day, 'w')).toBe('2026-11-30')
    }
    expect(periodKey('2026-12-07', 'w')).toBe('2026-12-07')
  })

  it('maps a day to its month', () => {
    expect(periodKey('2026-12-31', 'm')).toBe('2026-12')
  })
})
