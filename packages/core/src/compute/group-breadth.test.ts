import { describe, expect, it } from 'vitest'

import type { Quote } from '../domain/quote'
import { groupBreadth } from './group-breadth'

const quote = (price: number | null, prevClose = 100, limits = { up: 110, down: 90 }): Quote => ({
  id: 'tse:1101',
  name: 'x',
  price,
  prevClose,
  open: null,
  high: null,
  low: null,
  volume: null,
  limitUp: limits.up,
  limitDown: limits.down,
  bids: [],
  asks: [],
  time: 0,
})

describe('groupBreadth', () => {
  it('counts the moves and limits of the traded members, each weighing the same', () => {
    const breadth = groupBreadth([
      quote(110), // +10%, limit up
      quote(102), // +2%
      quote(100), // flat
      quote(95), // -5%
      quote(90), // -10%, limit down
      quote(null), // no trade yet: left out
    ])
    expect(breadth).toMatchObject({ traded: 5, up: 2, down: 2, flat: 1, limitUp: 1, limitDown: 1 })
    expect(breadth.meanChange).toBeCloseTo((0.1 + 0.02 + 0 - 0.05 - 0.1) / 5, 10)
    expect(breadth.medianChange).toBe(0)
  })

  it('weighs a 10 dollar stock like a 1,000 dollar one', () => {
    const breadth = groupBreadth([quote(11, 10), quote(990, 1000)])
    expect(breadth.meanChange).toBeCloseTo((0.1 - 0.01) / 2, 10)
    expect(breadth.medianChange).toBeCloseTo((0.1 - 0.01) / 2, 10)
  })

  it('has no mean or median when nothing traded', () => {
    expect(groupBreadth([quote(null)])).toMatchObject({
      traded: 0,
      meanChange: null,
      medianChange: null,
    })
  })
})
