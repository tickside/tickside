import { afterEach, describe, expect, it } from 'vitest'

import fixture from '../../../../tests/fixtures/yahoo/autocomplete-nvid.json'
import { setSkippedRowObserver, type SkippedRow } from '../../http/skipped-rows'
import { autocompleteSchema, normalizeAutocomplete } from './autocomplete'

describe('normalizeAutocomplete (recorded query "nvid", 2026-12-04)', () => {
  const entries = normalizeAutocomplete(autocompleteSchema.parse(fixture))

  it('keeps US stocks and ETFs', () => {
    expect(entries[0]).toEqual({ id: 'us:NVDA', code: 'NVDA', name: 'NVIDIA Corporation' })
    expect(entries.some((entry) => entry.code === 'NVDX')).toBe(true)
  })

  it('drops futures, foreign listings and other asset types', () => {
    const codes = entries.map((entry) => entry.code)
    expect(codes.some((code) => code.includes('=F') || code.includes('.'))).toBe(false)
  })
})

describe('a row it cannot read (ADR 0022)', () => {
  afterEach(() => setSkippedRowObserver(null))

  it('leaves out that one result and reports it, keeping the others', () => {
    const seen: SkippedRow[] = []
    setSkippedRowObserver((row) => seen.push(row))
    const [first, ...rest] = fixture.ResultSet.Result
    const broken = {
      ...fixture,
      ResultSet: { ...fixture.ResultSet, Result: [first, { ...first, symbol: 1 }, ...rest] },
    }
    expect(normalizeAutocomplete(autocompleteSchema.parse(broken))).toEqual(
      normalizeAutocomplete(autocompleteSchema.parse(fixture)),
    )
    expect(seen).toEqual([
      { source: 'yahoo', list: 'autocomplete', reason: expect.stringContaining('symbol') },
    ])
  })
})
