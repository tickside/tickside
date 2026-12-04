import { describe, expect, it } from 'vitest'

import fixture from '../../../../tests/fixtures/yahoo/autocomplete-nvid.json'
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
