import { describe, expect, it } from 'vitest'

import fixture from '../../../../tests/fixtures/tpex/mainboard-quotes.json'
import { mainboardQuotesSchema, normalizeMainboardQuotes } from './mainboard-quotes'

describe('normalizeMainboardQuotes (recorded 2026-12-03, subset of rows)', () => {
  const entries = normalizeMainboardQuotes(mainboardQuotesSchema.parse(fixture))
  const byCode = new Map(entries.map((entry) => [entry.code, entry]))

  it('maps OTC securities, including bond ETFs and preferreds, to the otc venue', () => {
    expect(byCode.get('6488')).toEqual({ id: 'otc:6488', code: '6488', name: '環球晶' })
    expect(byCode.get('00679B')?.id).toBe('otc:00679B')
    expect(byCode.get('8349A')?.id).toBe('otc:8349A')
  })
})
