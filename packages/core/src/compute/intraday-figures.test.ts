import { describe, expect, it } from 'vitest'

import type { QuoteExtras } from '../domain/fundamentals'
import type { InstrumentId } from '../domain/instrument'
import type { Quote } from '../domain/quote'

import { intradayFigures, sharesOfTotal } from './quote-metrics'

/** Taipei wall-clock time on a given date (UTC+8, no DST). */
const taipei = (date: string, time: string) => new Date(`${date}T${time}:00+08:00`)

const quote = (id: InstrumentId, volume: number | null): Quote => ({
  id,
  name: id,
  price: 100,
  prevClose: 100,
  open: null,
  high: null,
  low: null,
  volume,
  limitUp: null,
  limitDown: null,
  bids: [],
  asks: [],
  time: 0,
})

const extras = (values: Partial<QuoteExtras>): QuoteExtras => ({
  avgPrice: null,
  inside: null,
  outside: null,
  turnover: null,
  sector: null,
  openInterest: null,
  eps: null,
  pe: null,
  marketCap: null,
  high52: null,
  low52: null,
  prevVolume: null,
  breadth: null,
  orderFlow: null,
  ...values,
})

describe('intradayFigures', () => {
  it('compares a stock’s volume with the previous day’s and splits 內外盤', () => {
    const figures = intradayFigures(
      'tse:2330',
      quote('tse:2330', 36557),
      extras({ inside: 8983, outside: 24363, prevVolume: 31143, avgPrice: 2128 }),
      taipei('2026-12-08', '20:00'),
    )
    expect(figures.volumeRatio).toBeCloseTo(36557 / 31143)
    expect(figures.outsideShare).toBeCloseTo(24363 / (8983 + 24363))
    expect(figures.avgPrice).toBe(2128)
    expect(figures.futuresNight).toBe(false)
  })

  it('withholds a future’s ratio after its day session, when today’s volume is the night’s', () => {
    const flow = extras({ prevVolume: 98886 })
    const night = intradayFigures(
      'fut:WTX&',
      quote('fut:WTX&', 3030),
      flow,
      taipei('2026-12-08', '20:00'),
    )
    expect(night).toMatchObject({ volumeRatio: null, prevVolume: 98886, futuresNight: true })
    const early = intradayFigures(
      'fut:WTX&',
      quote('fut:WTX&', 3030),
      flow,
      taipei('2026-12-09', '07:00'),
    )
    expect(early.volumeRatio).toBeNull()

    const day = intradayFigures(
      'fut:WTX&',
      quote('fut:WTX&', 49443),
      flow,
      taipei('2026-12-09', '11:00'),
    )
    expect(day.futuresNight).toBe(false)
    expect(day.volumeRatio).toBeCloseTo(0.5, 2)
  })

  it('leaves 外盤比 empty when nothing traded at either side (indices report 0 and 0)', () => {
    const figures = intradayFigures(
      'tse:t00',
      quote('tse:t00', null),
      extras({ inside: 0, outside: 0 }),
      taipei('2026-12-08', '10:00'),
    )
    expect(figures.outsideShare).toBeNull()
    expect(figures.volumeRatio).toBeNull()
  })

  it('withholds the ratio on a weekday holiday, whose latest session is the night on its eve', () => {
    const figures = intradayFigures(
      'fut:WTX&',
      quote('fut:WTX&', 3030),
      extras({ prevVolume: 98886 }),
      taipei('2026-12-09', '10:00'),
      new Set(['2026-12-09']),
    )
    expect(figures).toMatchObject({ volumeRatio: null, futuresNight: true })
  })
})

describe('sharesOfTotal', () => {
  it('divides by the values’ own total, leaving missing values out', () => {
    expect(sharesOfTotal([300, null, 100, 600])).toEqual([0.3, null, 0.1, 0.6])
  })

  it('has no shares before anything traded', () => {
    expect(sharesOfTotal([0, 0])).toEqual([null, null])
    expect(sharesOfTotal([])).toEqual([])
  })
})
