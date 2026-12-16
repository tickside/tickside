import { afterEach, describe, expect, it } from 'vitest'
import { z } from 'zod/mini'

import { parseJson } from './request'
import { rowsOf, setSkippedRowObserver, type SkippedRow } from './skipped-rows'

const row = z.object({ symbol: z.string(), price: z.nullable(z.number()) })
const schema = z.object({ list: rowsOf(row, { source: 'yahoo', list: 'stockList' }) })
const context = { source: 'yahoo', url: 'https://example.test' }

afterEach(() => setSkippedRowObserver(null))

describe('rowsOf', () => {
  it('keeps the rows that match and reports the one that does not, instead of failing all', () => {
    const seen: SkippedRow[] = []
    setSkippedRowObserver((skipped) => seen.push(skipped))
    const parsed = parseJson(
      JSON.stringify({
        list: [
          { symbol: '2330.TW', price: 1000 },
          { symbol: '2317.TW', price: '212.0' },
          { symbol: '2454.TW', price: null },
        ],
      }),
      schema,
      context,
    )
    expect(parsed.list.map((r) => r.symbol)).toEqual(['2330.TW', '2454.TW'])
    expect(seen).toEqual([
      { source: 'yahoo', list: 'stockList', reason: expect.stringContaining('price') },
    ])
  })

  it('still fails the whole response when the list itself is not a list', () => {
    expect(() =>
      parseJson(JSON.stringify({ list: { symbol: '2330.TW' } }), schema, context),
    ).toThrow(/schema/)
  })

  it('fails the whole list when no row reads: a renamed field is a change of shape', () => {
    const seen: SkippedRow[] = []
    setSkippedRowObserver((skipped) => seen.push(skipped))
    const renamed = JSON.stringify({
      list: [
        { ticker: '2330.TW', price: 1 },
        { ticker: 'AAPL', price: 2 },
      ],
    })
    expect(() => parseJson(renamed, schema, context)).toThrow(/stockList: no row reads/)
    expect(seen).toEqual([])
    // An empty list is a list with nothing in it, not a change.
    expect(parseJson(JSON.stringify({ list: [] }), schema, context).list).toEqual([])
  })

  it('reports no row of a response that fails as a whole for another reason', () => {
    const seen: SkippedRow[] = []
    setSkippedRowObserver((skipped) => seen.push(skipped))
    const strict = z.object({
      list: rowsOf(row, { source: 'yahoo', list: 'stockList' }),
      total: z.number(),
    })
    const body = {
      list: [
        { symbol: 'A', price: 1 },
        { symbol: 'B', price: 'x' },
      ],
      total: 'n',
    }
    expect(() => parseJson(JSON.stringify(body), strict, context)).toThrow(/schema/)
    expect(seen).toEqual([])
    parseJson(JSON.stringify({ ...body, total: 2 }), strict, context)
    expect(seen).toHaveLength(1)
  })

  it('reports nothing when every row reads', () => {
    const seen: SkippedRow[] = []
    setSkippedRowObserver((skipped) => seen.push(skipped))
    parseJson(JSON.stringify({ list: [{ symbol: 'AAPL', price: 1 }] }), schema, context)
    expect(seen).toEqual([])
  })
})
