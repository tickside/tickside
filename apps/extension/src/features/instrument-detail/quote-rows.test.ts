import { describe, expect, it } from 'vitest'

import type { IntradayFigures } from '@tickside/core/compute/quote-metrics'
import type { QuoteExtras } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'

import { fitsAllFigures, quoteRows } from './quote-rows'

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

  it('keeps the everyday figures when compact, an ETF’s premium among them', () => {
    const rows = quoteRows({ ...input('tse:0050'), premium: { value: 0.001, live: true } }, true)
    expect(labels(rows)).toEqual([
      '開盤',
      '最高',
      '最低',
      '昨收',
      '均價',
      '成交量',
      '今/昨量',
      '振幅',
      '折溢價',
    ])
  })
})

describe('fitsAllFigures', () => {
  // 12 figures known up front, plus 52週高低 (2) that arrive later.
  it('counts 52週高低 before the daily history arrives', () => {
    expect(fitsAllFigures(input('tse:2330'), 14, { week52: true, premium: false })).toBe(true)
    expect(fitsAllFigures(input('tse:2330'), 13, { week52: true, premium: false })).toBe(false)
  })

  // The case that used to fetch daily history and then shrink to compact: an ETF has 15.
  it('counts an ETF’s premium too, so 14 cells are not enough for it', () => {
    expect(fitsAllFigures(input('tse:0050'), 14, { week52: true, premium: true })).toBe(false)
    expect(fitsAllFigures(input('tse:0050'), 15, { week52: true, premium: true })).toBe(true)
  })
})
