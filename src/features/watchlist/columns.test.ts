import { describe, expect, it } from 'vitest'

import { columnsNeed, resolveColumns } from './columns'

describe('resolveColumns', () => {
  it('defaults to price, change and sparkline', () => {
    expect(resolveColumns(null).map((c) => c.id)).toEqual(['sparkline', 'price', 'change'])
  })

  it('keeps registry order and drops unknown ids', () => {
    expect(resolveColumns(['volume', 'price', 'from-the-future']).map((c) => c.id)).toEqual([
      'price',
      'volume',
    ])
  })
})

describe('columnsNeed', () => {
  it('requests intraday bars only when a column needs them', () => {
    expect(columnsNeed(resolveColumns(null), 'intraday')).toBe(true)
    expect(columnsNeed(resolveColumns(['price', 'volume']), 'intraday')).toBe(false)
  })
})
