import { describe, expect, it } from 'vitest'

import type { IntradayFigures } from '@tickside/core/compute/quote-metrics'
import type { QuoteExtras } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'

import { hasShareCount, quoteRows, sharesOf } from './quote-rows'

const quote = (id: InstrumentId): Quote => ({
  id,
  name: id,
  price: 100,
  prevClose: 99,
  open: 99.5,
  high: 101,
  low: 98.5,
  volume: 12_000,
  limitUp: 108.5,
  limitDown: 89.5,
  bids: [],
  asks: [],
  time: 0,
})
const extras: QuoteExtras = {
  avgPrice: 99.8,
  inside: 5_000,
  outside: 6_000,
  turnover: 1.2e9,
  sector: null,
  openInterest: null,
  eps: null,
  pe: null,
  marketCap: null,
  high52: null,
  low52: null,
  prevVolume: 10_000,
  breadth: null,
  orderFlow: null,
}
const figures: IntradayFigures = {
  avgPrice: 99.8,
  outsideShare: 0.55,
  prevVolume: 10_000,
  volumeRatio: 1.2,
  futuresNight: false,
}

const input = (id: InstrumentId) => ({ instrumentId: id, quote: quote(id), extras, figures })
const labels = (rows: readonly { label: string }[]) => rows.map((row) => row.label)

describe('quoteRows', () => {
  it('lists a Taiwan stock’s figures, 52週 last once it has arrived', () => {
    expect(labels(quoteRows({ ...input('tse:2330'), week52: { high: 120, low: 80 } }))).toEqual([
      '開盤',
      '最高',
      '最低',
      '昨收',
      '均價',
      '成交量',
      '昨量',
      '今/昨量',
      '成交值',
      '振幅',
      '漲停',
      '跌停',
      '52週高',
      '52週低',
    ])
  })

  it('adds turnover after the volumes and market value after the traded value', () => {
    const rows = quoteRows({
      ...input('tse:2330'),
      shares: { count: 25_932_364_970, updated: Date.UTC(2026, 11, 11, 0, 2) },
    })
    expect(labels(rows).slice(5, 11)).toEqual([
      '成交量',
      '昨量',
      '今/昨量',
      '週轉率',
      '成交值',
      '市值',
    ])
    // 12,000 張 of 25.9 billion shares; 100 × 25.9 billion.
    expect(rows.find((row) => row.label === '週轉率')).toMatchObject({ value: '0.05%' })
    expect(rows.find((row) => row.label === '市值')).toMatchObject({ value: '2.6兆元' })
    expect(rows.find((row) => row.label === '市值')?.hint).toContain('Yahoo 12/11 更新')
  })

  it('has no market value or turnover without a share count', () => {
    const rows = labels(quoteRows(input('tse:2330')))
    expect(rows).not.toContain('市值')
    expect(rows).not.toContain('週轉率')
  })

  it('values a stock not traded yet today at the previous close', () => {
    const untraded = { ...quote('tse:2330'), price: null, volume: 0 }
    const rows = quoteRows({
      ...input('tse:2330'),
      quote: untraded,
      shares: { count: 1e9, updated: null },
    })
    // 99 (the previous close) × 1 billion shares.
    expect(rows.find((row) => row.label === '市值')).toMatchObject({ value: '990億元' })
    expect(rows.find((row) => row.label === '市值')?.hint).toContain('以昨收計')
    // No volume is a turnover of nothing, like the other volume figures.
    expect(rows.find((row) => row.label === '週轉率')).toMatchObject({ value: '0.00%' })
  })

  it('adds an ETF’s premium among the figures', () => {
    const rows = quoteRows({ ...input('tse:0050'), premium: { value: 0.001, live: true } })
    expect(rows.find((row) => row.label === '折溢價')).toMatchObject({
      value: '+0.10%',
      note: '溢價',
    })
  })
})

describe('hasShareCount', () => {
  it('asks only for a listed or OTC common stock', () => {
    expect(hasShareCount('tse:2330')).toBe(true)
    expect(hasShareCount('otc:6488')).toBe(true)
    // ETF, preferred share, warrant, ETN, index, US stock.
    const others: InstrumentId[] = [
      'tse:0050',
      'tse:2881A',
      'tse:030001',
      'tse:020000',
      'tse:t00',
      'us:AAPL',
    ]
    for (const id of others) expect(hasShareCount(id)).toBe(false)
  })
})

describe('sharesOf', () => {
  it('takes the share count, but not a TDR’s foreign share capital', () => {
    const updated = Date.UTC(2026, 11, 10, 18)
    expect(sharesOf({ shares: 25_932_364_970, updated, sector: '半導體' })).toEqual({
      count: 25_932_364_970,
      updated,
    })
    // 9103 (Yahoo fundamental 2026-12-11): 549,411,240 is the company's, not the receipts'.
    expect(sharesOf({ shares: 549_411_240, updated, sector: '存託憑證' })).toBeNull()
    expect(sharesOf({ shares: null, updated: null, sector: '金融業' })).toBeNull()
    expect(sharesOf(null)).toBeNull()
  })
})
