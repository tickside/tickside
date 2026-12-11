import { describe, expect, it } from 'vitest'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'

import { isTaiwanStockOrEtf, watchlistBreadth } from './group-strength'

const quote = (id: InstrumentId, price: number | null, prevClose = 100): Quote => ({
  id,
  name: id,
  price,
  prevClose,
  open: null,
  high: null,
  low: null,
  volume: null,
  limitUp: prevClose * 1.1,
  limitDown: prevClose * 0.9,
  bids: [],
  asks: [],
  time: 0,
})

const quotes = (...list: Quote[]) => Object.fromEntries(list.map((q) => [q.id, q]))

describe('watchlistBreadth', () => {
  it('counts Taiwan stocks and ETFs only, and names how many members it left out', () => {
    const items: InstrumentId[] = [
      'tse:3037',
      'otc:8358',
      'tse:3189',
      'tse:0050',
      'tse:t00',
      'fut:WTX&',
      'us:AAPL',
      'otc:710204',
    ]
    const result = watchlistBreadth(
      items,
      quotes(
        quote('tse:3037', 90), // limit down
        quote('otc:8358', 95),
        quote('tse:3189', 104),
        quote('tse:0050', 100),
        // Big moves that would swing the mean if they counted.
        quote('tse:t00', 50),
        quote('fut:WTX&', 150),
        quote('us:AAPL', 300),
        quote('otc:710204', 130), // a warrant's leveraged move
      ),
    )!
    expect(result.total).toBe(4)
    expect(result.others).toBe(4)
    expect(result.breadth).toMatchObject({ up: 1, down: 2, flat: 1, limitDown: 1, traded: 4 })
    expect(result.breadth.meanChange).toBeCloseTo((-0.1 - 0.05 + 0.04 + 0) / 4)
  })

  it('keeps the untraded in the total but out of the figures', () => {
    const result = watchlistBreadth(
      ['tse:1101', 'tse:1102', 'tse:1103'],
      quotes(quote('tse:1101', 101), quote('tse:1102', 99), quote('tse:1103', null)),
    )!
    expect(result.total - result.breadth.traded).toBe(1)
    expect(result.breadth.meanChange).toBeCloseTo(0)
  })

  it('counts a stock still without a quote among the left out, so the two add up', () => {
    const result = watchlistBreadth(
      ['tse:1101', 'tse:1102', 'tse:1103', 'tse:2330', 'us:AAPL'],
      quotes(quote('tse:1101', 101), quote('tse:1102', 99), quote('tse:1103', 100)),
    )!
    expect(result.total).toBe(3)
    expect(result.others).toBe(2)
  })

  it('has nothing to say about fewer than three quoted Taiwan stocks', () => {
    expect(
      watchlistBreadth(
        ['tse:2330', 'tse:2317', 'us:AAPL', 'us:MSFT'],
        quotes(quote('tse:2330', 101), quote('tse:2317', 99), quote('us:AAPL', 1)),
      ),
    ).toBeNull()
    // Three listed, one quote still loading.
    expect(
      watchlistBreadth(
        ['tse:2330', 'tse:2317', 'tse:2454'],
        quotes(quote('tse:2330', 101), quote('tse:2317', 99)),
      ),
    ).toBeNull()
  })
})

describe('isTaiwanStockOrEtf', () => {
  it('takes stocks, preferred shares, ETFs and TDRs, and leaves warrants out', () => {
    const taken: InstrumentId[] = ['tse:2330', 'tse:2881A', 'tse:0050', 'tse:00632R', 'tse:911868']
    const left: InstrumentId[] = [
      'tse:03001P',
      'otc:710204',
      'tse:t00',
      'otc:o00',
      'fut:WTX&',
      'us:AAPL',
    ]
    expect(taken.filter(isTaiwanStockOrEtf)).toEqual(taken)
    expect(left.filter(isTaiwanStockOrEtf)).toEqual([])
  })
})
