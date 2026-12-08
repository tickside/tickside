import { describe, expect, it } from 'vitest'

import type { Quote } from '@tickside/core/domain/quote'

import { marketStatusView, quoteView } from './views'

const PRE_MARKET = new Date('2026-12-08T05:30:00-05:00')

const aapl: Quote = {
  id: 'us:AAPL',
  name: '蘋果',
  price: 349.46,
  prevClose: 345.86,
  open: 346,
  high: 350,
  low: 345,
  volume: 30_017_583,
  limitUp: null,
  limitDown: null,
  bids: [],
  asks: [],
  time: Date.parse('2026-12-07T16:00:01-05:00'),
}

describe('quoteView: extended hours (ADR 0016)', () => {
  it('keeps the regular figures and sets the extended trade against the regular close', () => {
    const view = quoteView(
      {
        ...aapl,
        extended: {
          session: '盤前',
          price: 348.5298,
          change: 348.5298 - 349.46,
          time: Date.parse('2026-12-08T05:21:00-05:00'),
        },
      },
      PRE_MARKET,
      undefined,
    )
    expect(view).toMatchObject({ price: 349.46, change: 3.6, changePercent: 1.04 })
    expect(view.extendedHours).toEqual({
      session: '盤前',
      price: 348.5298,
      change: -0.9302,
      // −0.9302 / 349.46, not / 348.5298 nor against prevClose.
      changePercent: -0.27,
      time: '2026-12-08T05:21:00-05:00',
    })
  })

  it('has no extendedHours without an extended trade', () => {
    expect(quoteView(aapl, PRE_MARKET, undefined)).not.toHaveProperty('extendedHours')
  })
})

describe('marketStatusView: extended hours', () => {
  it('names the US extended session without calling it trading', () => {
    const view = marketStatusView('us', PRE_MARKET, undefined)
    expect(view).toMatchObject({ status: '盤前', trading: false, extendedHours: true })
    expect(view.sessions.filter((s) => s.extendedHours).map((s) => s.name)).toEqual([
      '盤前',
      '盤後',
      '夜間',
    ])
    expect(view.sessions.find((s) => s.name === '夜間')).toHaveProperty('note')
  })

  it('leaves Taiwan without extended hours', () => {
    const view = marketStatusView('tse', PRE_MARKET, undefined)
    expect(view).not.toHaveProperty('extendedHours')
    expect(view.sessions.some((s) => 'extendedHours' in s)).toBe(false)
  })
})
