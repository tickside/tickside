import { describe, expect, it } from 'vitest'

import { extrasVenues } from './fundamentals'

describe('extrasVenues', () => {
  it('keeps the Taiwan venues that move a list’s 盤中 figures, once each', () => {
    expect(extrasVenues(['tse:2330', 'tse:2317', 'otc:6488', 'fut:WTX&'])).toEqual([
      'tse',
      'otc',
      'fut',
    ])
  })

  it('leaves US rows out, which have none of the figures', () => {
    expect(extrasVenues(['tse:2330', 'us:AAPL'])).toEqual(['tse'])
    expect(extrasVenues(['us:AAPL'])).toEqual([])
  })
})
