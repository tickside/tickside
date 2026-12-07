import { describe, expect, it } from 'vitest'

import {
  fromYahooTwSymbol,
  fromMisChannel,
  instrumentId,
  isIndex,
  isInstrumentId,
  NASDAQ,
  parseInstrumentId,
  TAIEX,
  toMisChannel,
  toYahooSymbol,
  TPEX_INDEX,
  TX_NEAR,
  venueOf,
  yahooLookup,
} from './instrument'

describe('instrumentId', () => {
  it('normalises case the way each upstream expects', () => {
    expect(instrumentId('tse', '00631l')).toBe('tse:00631L')
    expect(instrumentId('tse', 'T00')).toBe(TAIEX)
    expect(instrumentId('fut', 'wtx&')).toBe(TX_NEAR)
    expect(instrumentId('us', 'aapl')).toBe('us:AAPL')
  })

  it('validates codes per venue', () => {
    expect(() => instrumentId('tse', '23 30')).toThrow('Invalid tse code')
    expect(() => instrumentId('tse', 'WTX&')).toThrow('Invalid tse code')
    expect(() => instrumentId('fut', 'WTX&&')).toThrow('Invalid fut code')
    expect(instrumentId('fut', 'WTXU6')).toBe('fut:WTXU6')
    expect(instrumentId('us', 'BRK-B')).toBe('us:BRK-B')
    expect(instrumentId('us', '^gspc')).toBe('us:^GSPC')
  })

  it('rejects malformed ids', () => {
    expect(() => parseInstrumentId('nyse:AAPL')).toThrow('Invalid instrument id')
    expect(() => parseInstrumentId('2330')).toThrow('Invalid instrument id')
  })

  it('keeps everything after the first colon as the code', () => {
    expect(parseInstrumentId('us:^IXIC')).toEqual({ venue: 'us', code: '^IXIC' })
    expect(venueOf(TX_NEAR)).toBe('fut')
  })
})

describe('MIS channel conversion', () => {
  it.each([
    ['tse:2330', 'tse', '2330.tw'],
    ['otc:6488', 'otc', '6488.tw'],
    ['tse:00631L', 'tse', '00631L.tw'],
    [TAIEX, 'tse', 't00.tw'],
    [TPEX_INDEX, 'otc', 'o00.tw'],
  ] as const)('%s <-> %s_%s', (id, ex, ch) => {
    expect(toMisChannel(id)).toBe(`${ex}_${ch}`)
    expect(fromMisChannel(ex, ch)).toBe(id)
  })

  it('refuses instruments MIS does not carry', () => {
    expect(() => toMisChannel(TX_NEAR)).toThrow('Not a MIS instrument')
    expect(fromMisChannel('fut', 'TXF.tw')).toBeNull()
  })
})

describe('Yahoo symbol conversion', () => {
  it.each([
    ['tse:2330', '2330.TW'],
    ['otc:6488', '6488.TWO'],
    [TAIEX, '^TWII'],
    [TPEX_INDEX, '^TWOII'],
    [TX_NEAR, 'WTX&'],
    ['us:AAPL', 'AAPL'],
    [NASDAQ, '^IXIC'],
  ] as const)('%s -> %s', (id, symbol) => {
    expect(toYahooSymbol(id)).toBe(symbol)
  })

  it('maps response symbols back through the requested ids', () => {
    const lookup = yahooLookup([TX_NEAR, 'us:AAPL', TAIEX])
    expect(lookup.get('WTX&')).toBe(TX_NEAR)
    expect(lookup.get('^TWII')).toBe(TAIEX)
    expect(lookup.get('MSFT')).toBeUndefined()
  })
})

describe('isIndex', () => {
  it('recognises TW and US indices only', () => {
    expect(isIndex(TAIEX)).toBe(true)
    expect(isIndex(NASDAQ)).toBe(true)
    expect(isIndex('tse:2330')).toBe(false)
    expect(isIndex(TX_NEAR)).toBe(false)
  })
})

describe('isInstrumentId', () => {
  it('accepts well-formed ids of every venue and rejects the rest', () => {
    expect(['tse:2330', TAIEX, TX_NEAR, 'us:^IXIC'].every(isInstrumentId)).toBe(true)
    expect(['2330', 'nyse:AAPL', 'tse:', 'fut:WTX&&'].some(isInstrumentId)).toBe(false)
  })
})

describe('fromYahooTwSymbol', () => {
  it('maps listed and OTC symbols and rejects others', () => {
    expect(fromYahooTwSymbol('2330.TW')).toBe('tse:2330')
    expect(fromYahooTwSymbol('6488.TWO')).toBe('otc:6488')
    expect(fromYahooTwSymbol('00631L.TW')).toBe('tse:00631L')
    expect(fromYahooTwSymbol('^TWII')).toBeNull()
    expect(fromYahooTwSymbol('NVDA')).toBeNull()
  })
})
