import { describe, expect, it } from 'vitest'

import { groupBreadth } from '@tickside/core/compute/group-breadth'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'

import { breadthParts } from './group-summary'

const quote = (id: InstrumentId, price: number | null, prevClose = 100): Quote => ({
  id,
  name: id,
  price,
  prevClose,
  open: null,
  high: null,
  low: null,
  volume: 1_234,
  limitUp: prevClose + 10,
  limitDown: prevClose - 10,
  bids: [],
  asks: [],
  time: 0,
})

describe('breadthParts', () => {
  it('splits the bar by the traded counts', () => {
    const breadth = groupBreadth([
      quote('tse:1101', 101),
      quote('tse:1102', 100),
      quote('tse:1103', 99),
      quote('tse:1104', 98),
    ])
    expect(breadthParts(breadth)).toEqual({ up: '25%', flat: '25%', down: '50%' })
  })

  it('draws nothing when nothing traded', () => {
    expect(breadthParts(groupBreadth([quote('tse:1101', null)]))).toEqual({
      up: '0%',
      flat: '0%',
      down: '0%',
    })
  })
})
