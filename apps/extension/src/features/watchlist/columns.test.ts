import { describe, expect, it } from 'vitest'

import { columnsNeed, resolveColumns, resolveView, viewColumns, VIEWS } from './columns'

const ids = (columns: { id: string }[]) => columns.map((c) => c.id)

describe('resolveColumns', () => {
  it('defaults to sparkline, price and change', () => {
    expect(ids(resolveColumns(null))).toEqual(['sparkline', 'price', 'change'])
  })

  it('keeps registry order and drops unknown ids', () => {
    expect(ids(resolveColumns(['volume', 'price', 'from-the-future']))).toEqual(['price', 'volume'])
  })
})

describe('views', () => {
  it('falls back to the trend view, but keeps pre-view custom columns as the custom view', () => {
    expect(resolveView(null, null).id).toBe('trend')
    expect(resolveView('gone', ['volume']).id).toBe('trend')
    expect(resolveView(null, ['volume']).id).toBe('custom')
    expect(resolveView('technical', ['volume']).id).toBe('technical')
  })

  it('lists preset columns in the view order and custom columns from settings', () => {
    const technical = VIEWS.find((v) => v.id === 'technical')!
    expect(ids(viewColumns(technical, null))).toEqual(['change', 'ma20Gap', 'return5d', 'range52w'])
    expect(ids(viewColumns(resolveView('custom', null), ['amplitude', 'price']))).toEqual([
      'price',
      'amplitude',
    ])
  })
})

describe('columnsNeed', () => {
  it('requests intraday or daily bars only when a visible column needs them', () => {
    const trend = viewColumns(resolveView('trend', null), null)
    const technical = viewColumns(resolveView('technical', null), null)
    expect(columnsNeed(trend, 'intraday')).toBe(true)
    expect(columnsNeed(trend, 'daily')).toBe(false)
    expect(columnsNeed(technical, 'daily')).toBe(true)
    expect(columnsNeed(technical, 'intraday')).toBe(false)
  })

  it('requests the 盤中 statistics only for the 盤中 view or a custom column that shows them', () => {
    const intraday = viewColumns(resolveView('intraday', null), null)
    expect(ids(intraday)).toEqual(['price', 'change', 'outsideShare', 'volumeRatio'])
    expect(columnsNeed(intraday, 'extras')).toBe(true)
    for (const view of VIEWS.filter((v) => v.id !== 'intraday' && v.id !== 'custom')) {
      expect(columnsNeed(viewColumns(view, null), 'extras')).toBe(false)
    }
    expect(columnsNeed(viewColumns(resolveView('custom', null), ['prevVolume']), 'extras')).toBe(
      true,
    )
  })
})
