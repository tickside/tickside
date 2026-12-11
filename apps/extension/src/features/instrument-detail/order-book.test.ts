import { describe, expect, it } from 'vitest'

import { levelLimit } from './order-book'

const LIMITS = { limitUp: 55.6, limitDown: 45.6 }

describe('levelLimit', () => {
  it('marks the levels at the limit prices', () => {
    expect(levelLimit({ price: 55.6, size: 120 }, LIMITS)).toBe('up')
    expect(levelLimit({ price: 45.6, size: 3_000 }, LIMITS)).toBe('down')
  })

  it('leaves the other priced levels alone', () => {
    expect(levelLimit({ price: 55.5, size: 1 }, LIMITS)).toBeNull()
    expect(levelLimit({ price: 45.65, size: 1 }, LIMITS)).toBeNull()
  })

  it('never marks the market-order level, even on a stock locked at its limit', () => {
    expect(levelLimit({ price: 'market', size: 8_000 }, LIMITS)).toBeNull()
  })

  it('marks nothing without limits or without a level', () => {
    expect(levelLimit({ price: 45.6, size: 1 }, { limitUp: null, limitDown: null })).toBeNull()
    expect(levelLimit(undefined, LIMITS)).toBeNull()
  })
})
