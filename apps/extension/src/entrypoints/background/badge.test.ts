import { describe, expect, it } from 'vitest'

import { TAIEX } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'

import { buildBadge, displayedBadge } from './badge'

const taiex: Quote = {
  id: TAIEX,
  name: '加權指數',
  price: 23_100,
  prevClose: 22_500,
  open: null,
  high: null,
  low: null,
  volume: null,
  limitUp: null,
  limitDown: null,
  bids: [],
  asks: [],
  time: 0,
}

describe('displayedBadge', () => {
  const badge = buildBadge({ [TAIEX]: taiex }, 'red-up')

  it('shows the badge as built outside work mode', () => {
    expect(badge).not.toBeNull()
    expect(displayedBadge(badge!, false)).toEqual(badge)
  })

  it('shows no number, no market colour and no quotes in work mode', () => {
    expect(badge!.text).toBe('+2.7')
    const shown = displayedBadge(badge!, true)
    expect(shown.text).toBe('')
    expect(shown.color).not.toBe(badge!.color)
    expect(shown.title).toBe('tickside')
  })
})
