import { describe, expect, it } from 'vitest'

import {
  fromMisChannel,
  fromYahooSymbol,
  isIndex,
  parseSecurityId,
  securityId,
  TAIEX,
  toMisChannel,
  toYahooSymbol,
  TPEX_INDEX,
} from './symbol'

describe('securityId', () => {
  it('normalises security codes to upper case and index codes to lower case', () => {
    expect(securityId('tse', '00631l')).toBe('tse:00631L')
    expect(securityId('tse', 'T00')).toBe(TAIEX)
    expect(toMisChannel(securityId('tse', '00631l'))).toBe('tse_00631L.tw')
  })

  it('rejects codes that cannot be a security', () => {
    expect(() => securityId('tse', '')).toThrow('Invalid security code')
    expect(() => securityId('tse', '23 30')).toThrow('Invalid security code')
    expect(() => parseSecurityId('nyse:AAPL')).toThrow('Invalid security id')
  })
})

describe('MIS channel conversion', () => {
  it.each([
    ['tse:2330', 'tse', '2330.tw'],
    ['otc:6488', 'otc', '6488.tw'],
    [TAIEX, 'tse', 't00.tw'],
    [TPEX_INDEX, 'otc', 'o00.tw'],
  ] as const)('%s <-> %s_%s', (id, ex, ch) => {
    expect(toMisChannel(id)).toBe(`${ex}_${ch}`)
    expect(fromMisChannel(ex, ch)).toBe(id)
  })

  it('ignores markets it does not model', () => {
    expect(fromMisChannel('fut', 'TXF.tw')).toBeNull()
  })
})

describe('Yahoo symbol conversion', () => {
  it.each([
    ['tse:2330', '2330.TW'],
    ['otc:6488', '6488.TWO'],
    [TAIEX, '^TWII'],
    [TPEX_INDEX, '^TWOII'],
  ] as const)('%s <-> %s', (id, symbol) => {
    expect(toYahooSymbol(id)).toBe(symbol)
    expect(fromYahooSymbol(symbol)).toBe(id)
  })

  it('returns null for symbols outside TWSE/TPEx', () => {
    expect(fromYahooSymbol('AAPL')).toBeNull()
    expect(fromYahooSymbol('WTX&')).toBeNull()
  })
})

describe('isIndex', () => {
  it('distinguishes indices from securities', () => {
    expect(isIndex(TAIEX)).toBe(true)
    expect(isIndex('tse:2330')).toBe(false)
  })
})
