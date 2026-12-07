import { describe, expect, it } from 'vitest'

import fixture from '../../../../tests/fixtures/twse/stock-day-all.json'
import { normalizeStockDayAll, stockDayAllSchema } from './stock-day-all'

describe('normalizeStockDayAll (recorded 2026-12-03, subset of rows)', () => {
  const entries = normalizeStockDayAll(stockDayAllSchema.parse(fixture))
  const byCode = new Map(entries.map((entry) => [entry.code, entry]))

  it('keeps stocks, ETFs and ETNs as listed instruments', () => {
    expect(byCode.get('2330')).toEqual({ id: 'tse:2330', code: '2330', name: '台積電' })
    expect(byCode.get('00631L')?.id).toBe('tse:00631L')
    expect(byCode.get('020000')?.id).toBe('tse:020000')
  })

  it('maps every row', () => {
    expect(entries).toHaveLength(fixture.length)
  })
})
