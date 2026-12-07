import { describe, expect, it } from 'vitest'

import { NASDAQ, TAIEX, TX_NEAR } from '@tickside/core/domain/instrument'

import { quoteKeys, quoteSourceOf } from './quotes'

describe('quoteSourceOf', () => {
  it('routes TWSE/TPEx to MIS and everything else to Yahoo', () => {
    expect(quoteSourceOf('tse:2330')).toBe('mis')
    expect(quoteSourceOf(TAIEX)).toBe('mis')
    expect(quoteSourceOf('otc:6488')).toBe('mis')
    expect(quoteSourceOf(TX_NEAR)).toBe('yahoo')
    expect(quoteSourceOf(NASDAQ)).toBe('yahoo')
  })
})

describe('quoteKeys', () => {
  it('ignores id order so the same set shares one cache entry', () => {
    expect(quoteKeys.list('mis', ['tse:2330', TAIEX])).toEqual(
      quoteKeys.list('mis', [TAIEX, 'tse:2330']),
    )
  })
})
