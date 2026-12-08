import { describe, expect, it } from 'vitest'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'

import { nextSort, sortItems } from './sort'

const quote = (id: InstrumentId, price: number | null, prevClose = 100): Quote => ({
  id,
  name: id,
  price,
  prevClose,
  open: null,
  high: null,
  low: null,
  volume: null,
  limitUp: null,
  limitDown: null,
  bids: [],
  asks: [],
  time: 0,
})

const items: InstrumentId[] = ['tse:a1', 'tse:b2', 'tse:c3', 'tse:d4']
const quoteMap: Partial<Record<InstrumentId, Quote>> = {
  'tse:a1': quote('tse:a1', 101), // +1%
  'tse:b2': quote('tse:b2', 95), // −5%
  'tse:c3': quote('tse:c3', null), // no trade yet
  'tse:d4': quote('tse:d4', 50, 40), // +25%
}
const quotes = (id: InstrumentId) => {
  const q = quoteMap[id]
  return q && { quote: q, technical: null, figures: null }
}

describe('sortItems', () => {
  it('keeps the stored order when not sorted or the column is unknown', () => {
    expect(sortItems(items, null, quotes)).toBe(items)
    expect(sortItems(items, { column: 'sparkline', direction: 'desc' }, quotes)).toBe(items)
    expect(sortItems(items, { column: 'gone', direction: 'desc' }, quotes)).toBe(items)
  })

  it('sorts by the column value with missing values last in both directions', () => {
    expect(sortItems(items, { column: 'change', direction: 'desc' }, quotes)).toEqual([
      'tse:d4',
      'tse:a1',
      'tse:b2',
      'tse:c3',
    ])
    expect(sortItems(items, { column: 'change', direction: 'asc' }, quotes)).toEqual([
      'tse:b2',
      'tse:a1',
      'tse:d4',
      'tse:c3',
    ])
  })

  it('puts rows without a quote last, in stored order', () => {
    const sorted = sortItems(
      ['us:X', ...items, 'us:Y'],
      { column: 'price', direction: 'asc' },
      quotes,
    )
    expect(sorted.slice(-3)).toEqual(['us:X', 'tse:c3', 'us:Y'])
  })

  it('does not reorder the input array', () => {
    const copy = [...items]
    sortItems(copy, { column: 'price', direction: 'desc' }, quotes)
    expect(copy).toEqual(items)
  })
})

describe('nextSort', () => {
  it('cycles descending, ascending, off; a new column starts descending', () => {
    const desc = nextSort(null, 'change')
    expect(desc).toEqual({ column: 'change', direction: 'desc' })
    const asc = nextSort(desc, 'change')
    expect(asc).toEqual({ column: 'change', direction: 'asc' })
    expect(nextSort(asc, 'change')).toBeNull()
    expect(nextSort(asc, 'price')).toEqual({ column: 'price', direction: 'desc' })
  })
})
