import { describe, expect, it } from 'vitest'

import { cellNumber, rocToIso } from './roc-date'

describe('rocToIso', () => {
  it('converts ROC dates and rejects anything else', () => {
    expect(rocToIso('1151203')).toBe('2026-12-03')
    expect(rocToIso('990105')).toBe('2010-01-05')
    expect(rocToIso('2026-12-03')).toBeNull()
  })
})

describe('cellNumber', () => {
  it('parses numbers and treats placeholders as missing', () => {
    expect(cellNumber('23.56')).toBe(23.56)
    expect(cellNumber('1,217.0000')).toBe(1217)
    expect(cellNumber('')).toBeNull()
    expect(cellNumber('N/A')).toBeNull()
    expect(cellNumber('註4')).toBeNull()
    expect(cellNumber(undefined)).toBeNull()
  })
})
