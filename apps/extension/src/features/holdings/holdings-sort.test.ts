import { describe, expect, it } from 'vitest'

import { holdingsSortOf, nextHoldingsSort, sortRows } from './holdings-sort'

interface Row {
  code: string
  gain: number | null
}
const rows: Row[] = [
  { code: '2330', gain: 100 },
  { code: '0050', gain: null },
  { code: '2317', gain: -40 },
  { code: '00878', gain: 100 },
  { code: '6488', gain: 5 },
]
const sorted = (sort: Parameters<typeof sortRows>[1]) =>
  sortRows(
    rows,
    sort,
    (row) => row.code,
    (row) => row.gain,
  ).map((row) => row.code)

describe('sortRows', () => {
  it('keeps the list’s own order when unsorted', () => {
    expect(sorted(null)).toEqual(['2330', '0050', '2317', '00878', '6488'])
  })

  it('orders a figure either way, rows without it last both times, ties in list order', () => {
    expect(sorted({ column: 'gain', direction: 'desc' })).toEqual([
      '2330',
      '00878',
      '6488',
      '2317',
      '0050',
    ])
    expect(sorted({ column: 'gain', direction: 'asc' })).toEqual([
      '2317',
      '6488',
      '2330',
      '00878',
      '0050',
    ])
  })

  it('orders by code as a statement lists them, whatever the figures', () => {
    expect(sorted({ column: 'code', direction: 'asc' })).toEqual([
      '0050',
      '00878',
      '2317',
      '2330',
      '6488',
    ])
    expect(sorted({ column: 'code', direction: 'desc' })).toEqual([
      '6488',
      '2330',
      '2317',
      '00878',
      '0050',
    ])
  })
})

describe('nextHoldingsSort', () => {
  it('cycles a figure biggest first, smallest first, then back to the list’s order', () => {
    const first = nextHoldingsSort(null, 'gain')
    expect(first).toEqual({ column: 'gain', direction: 'desc' })
    const second = nextHoldingsSort(first, 'gain')
    expect(second).toEqual({ column: 'gain', direction: 'asc' })
    expect(nextHoldingsSort(second, 'gain')).toBeNull()
  })

  it('cycles the code smallest first, and starts over on another column', () => {
    expect(nextHoldingsSort(null, 'code')).toEqual({ column: 'code', direction: 'asc' })
    expect(nextHoldingsSort({ column: 'code', direction: 'asc' }, 'code')).toEqual({
      column: 'code',
      direction: 'desc',
    })
    expect(nextHoldingsSort({ column: 'code', direction: 'desc' }, 'code')).toBeNull()
    expect(nextHoldingsSort({ column: 'code', direction: 'desc' }, 'gain')).toEqual({
      column: 'gain',
      direction: 'desc',
    })
  })
})

describe('holdingsSortOf', () => {
  it('drops a stored column this list does not have', () => {
    expect(holdingsSortOf({ column: 'day', direction: 'asc' }, ['unrealized', 'day'])).toEqual({
      column: 'day',
      direction: 'asc',
    })
    expect(holdingsSortOf({ column: 'code', direction: 'desc' }, [])).toEqual({
      column: 'code',
      direction: 'desc',
    })
    expect(holdingsSortOf({ column: 'weight', direction: 'asc' }, ['unrealized'])).toBeNull()
    expect(holdingsSortOf(null, ['unrealized'])).toBeNull()
  })
})
