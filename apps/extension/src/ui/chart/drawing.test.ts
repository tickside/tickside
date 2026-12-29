import { describe, expect, it } from 'vitest'

import { extentOf, rangeShowing } from './drawing'

describe('extentOf', () => {
  it('spans every line from its first price to its last', () => {
    const gap = null
    expect(
      extentOf([
        [gap, gap, 5, gap, 6, gap],
        [gap, 4, 4, gap, gap, gap],
        [gap, gap, gap, gap, gap, gap],
      ]),
    ).toEqual({ from: 1, to: 4 })
    expect(extentOf([[gap]])).toBeNull()
  })
})

describe('rangeShowing', () => {
  const shape = { from: 100, to: 200 }

  it('leaves alone a view that has all of it, wide or barely', () => {
    expect(rangeShowing({ from: 0, to: 260 }, shape)).toBeNull()
    expect(rangeShowing(shape, shape)).toBeNull()
  })

  it('goes back to where it begins, the right edge where the user left it', () => {
    expect(rangeShowing({ from: 130, to: 212 }, shape)).toEqual({ from: 85, to: 212 })
  })

  it('comes back from the past, as wide as it was if that is wider', () => {
    expect(rangeShowing({ from: 0, to: 60 }, shape)).toEqual({ from: 85, to: 202 })
    expect(rangeShowing({ from: -200, to: 150 }, shape)).toEqual({ from: -148, to: 202 })
  })

  it('does not zoom out all the way from bars long after it', () => {
    expect(rangeShowing({ from: 900, to: 990 }, shape)).toEqual({ from: 85, to: 202 })
  })
})
