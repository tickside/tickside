import { describe, expect, it } from 'vitest'

import { auctionMove } from './odd-lot-move'

describe('auctionMove', () => {
  it('moves against the reference price, not the close (6488: 541 on a 533 reference)', () => {
    const move = auctionMove({ price: 541, prevClose: 533 })
    expect(move?.points).toBe(8)
    expect(move?.ratio).toBeCloseTo(8 / 533)
  })

  it('is flat at the reference (2330: 2,140 on 2,140)', () => {
    expect(auctionMove({ price: 2140, prevClose: 2140 })).toEqual({ points: 0, ratio: 0 })
  })

  it('has no move without a match or a reference', () => {
    expect(auctionMove({ price: null, prevClose: 533 })).toBeNull()
    expect(auctionMove({ price: 541, prevClose: null })).toBeNull()
  })
})
