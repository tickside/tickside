import { describe, expect, it } from 'vitest'

import type { AlertCondition } from '@/domain/alerts'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { DailyHistory } from '@tickside/core/compute/stock-features/history'
import type { Quote } from '@tickside/core/domain/quote'

import {
  appendSample,
  conditionHolds,
  conditionsApply,
  dataNeeded,
  historyFor,
  metricValue,
  sampleOf,
  SAMPLE_WINDOW_MS,
  type Sample,
} from './alert-metrics'

const quote = (price: number | null, extra: Partial<Quote> = {}): Quote => ({
  id: 'tse:2330',
  name: '台積電',
  price,
  prevClose: 100,
  open: null,
  high: null,
  low: null,
  volume: null,
  limitUp: 110,
  limitDown: 90,
  bids: [],
  asks: [],
  time: 0,
  ...extra,
})

const NOW = new Date('2026-12-03T10:00:00+08:00').getTime()
const MIN = 60_000
const sample = (minutesAgo: number, price: number | null, extra: Partial<Sample> = {}): Sample => ({
  t: NOW - minutesAgo * MIN,
  price,
  high: price,
  low: price,
  atLimitUp: false,
  ...extra,
})

const holds = (condition: AlertCondition, q: Quote, history: Sample[] = []) =>
  conditionHolds(condition, { quote: q, history, now: NOW })
const value = (condition: AlertCondition, q: Quote, history: Sample[] = []) =>
  metricValue(condition, { quote: q, history, now: NOW })

const move = (minutes: number): AlertCondition => ({
  metric: 'move',
  op: 'gte',
  value: 0.02,
  params: { minutes },
})

describe('price and change', () => {
  it('compares thresholds inclusively', () => {
    expect(holds({ metric: 'price', op: 'gte', value: 105 }, quote(105))).toBe(true)
    expect(holds({ metric: 'price', op: 'gte', value: 105 }, quote(104.5))).toBe(false)
    expect(holds({ metric: 'price', op: 'lte', value: 95 }, quote(95))).toBe(true)
    expect(holds({ metric: 'change', op: 'gte', value: 0.05 }, quote(105))).toBe(true)
    expect(holds({ metric: 'change', op: 'lte', value: -0.03 }, quote(97))).toBe(true)
    expect(holds({ metric: 'change', op: 'lte', value: -0.03 }, quote(98))).toBe(false)
  })

  it('never holds before the first trade, or for an unknown metric', () => {
    expect(holds({ metric: 'price', op: 'lte', value: 95 }, quote(null))).toBe(false)
    expect(holds({ metric: 'from-the-future', op: 'gte', value: 0 }, quote(100))).toBe(false)
  })
})

describe('intraday metrics', () => {
  it('measures the open gap, drawdown from the high, rebound from the low and amplitude', () => {
    const q = quote(97, { open: 103, high: 104, low: 96 })
    expect(value({ metric: 'gap', op: 'gte', value: 0 }, q)).toBeCloseTo(0.03)
    expect(value({ metric: 'drawdown', op: 'gte', value: 0 }, q)).toBeCloseTo(1 - 97 / 104)
    expect(value({ metric: 'rebound', op: 'gte', value: 0 }, q)).toBeCloseTo(97 / 96 - 1)
    expect(value({ metric: 'amplitude', op: 'gte', value: 0 }, q)).toBeCloseTo(0.08)
  })

  it('compares against the sample from N minutes ago', () => {
    const history = [sample(6, 100), sample(5, 101), sample(1, 102.5)]
    // 5 minutes ago the price was 101: +2.97 %.
    expect(value(move(5), quote(104), history)).toBeCloseTo(104 / 101 - 1)
    expect(holds(move(5), quote(104), history)).toBe(true)
    // Within the last minute: +1.5 %, not enough.
    expect(holds(move(1), quote(104), history)).toBe(false)
    // Not watched long enough for a 10-minute window: unknown, never holds.
    expect(value(move(10), quote(104), history)).toBeNull()
  })

  it('reports a new high or low only against an earlier check of the day', () => {
    const newHigh: AlertCondition = { metric: 'new-high', op: 'true' }
    const newLow: AlertCondition = { metric: 'new-low', op: 'true' }
    const before = [sample(1, 101, { high: 102, low: 99 })]
    expect(holds(newHigh, quote(103, { high: 103, low: 99 }), before)).toBe(true)
    expect(holds(newHigh, quote(101, { high: 102, low: 99 }), before)).toBe(false)
    expect(holds(newLow, quote(98, { high: 102, low: 98 }), before)).toBe(true)
    // The first check of the day has nothing to compare with.
    expect(holds(newHigh, quote(103, { high: 103, low: 99 }), [])).toBe(false)
  })
})

describe('volume ratio', () => {
  // Average cumulative volume by minute of the day (Taipei): 1,000 lots by 10:00, 3,000 by 13:30.
  const intraday = { marks: [540, 600, 810], cumulative: [0, 1_000, 3_000], days: 20 }
  const ratio = (q: Quote) =>
    metricValue(
      { metric: 'volume-ratio', op: 'gte', value: 2 },
      { quote: q, history: [], now: NOW, intraday },
    )

  it("compares today's volume with the usual volume by now, not by the last trade", () => {
    // Regression (review 2026-12-10): a quote's time is its last trade (Yahoo); a stock last
    // traded at 09:20 looked three times busier than usual at 10:00.
    const lastTradeAt0920 = Date.parse('2026-12-03T09:20:00+08:00')
    expect(ratio(quote(100, { volume: 1_000, time: lastTradeAt0920 }))).toBeCloseTo(1)
  })

  it('is unknown before the first trade of the day', () => {
    expect(ratio(quote(null, { volume: null, time: 0 }))).toBeNull()
  })
})

describe('price limits', () => {
  it('detects limit up / down and an opening after a check at the limit', () => {
    expect(holds({ metric: 'at-limit-up', op: 'true' }, quote(110))).toBe(true)
    expect(holds({ metric: 'at-limit-down', op: 'true' }, quote(90))).toBe(true)
    const opened: AlertCondition = { metric: 'limit-up-opened', op: 'true' }
    expect(holds(opened, quote(109.5), [sample(0.5, 110, { atLimitUp: true })])).toBe(true)
    expect(holds(opened, quote(110), [sample(0.5, 110, { atLimitUp: true })])).toBe(false)
    expect(holds(opened, quote(109.5), [sample(0.5, 109, { atLimitUp: false })])).toBe(false)
    expect(holds(opened, quote(109.5), [])).toBe(false)
  })

  it('reads the queue bid at the limit-up price only while locked there', () => {
    const thin: AlertCondition = { metric: 'limit-up-bid', op: 'lte', value: 500 }
    const locked = quote(110, { bids: [{ price: 110, size: 320 }] })
    expect(value(thin, locked)).toBe(320)
    expect(holds(thin, locked)).toBe(true)
    expect(holds(thin, quote(109.5, { bids: [{ price: 109.5, size: 10 }] }))).toBe(false)
  })

  it('counts market bids queued at the limit together with bids at the limit price', () => {
    // Shapes recorded from MIS on 2026-12-07 (packages/core/tests/fixtures/mis/stock-info-limit-up.json).
    const thin: AlertCondition = { metric: 'limit-up-bid', op: 'lte', value: 500 }
    const withMarket = quote(110, {
      bids: [
        { price: 'market', size: 1668 },
        { price: 110, size: 188 },
        { price: 109.5, size: 3 },
      ],
    })
    expect(value(thin, withMarket)).toBe(1856)
    expect(holds(thin, withMarket)).toBe(false)
    // Traded at the limit but not locked: sellers wait at the limit, the best bid is lower.
    const touched = quote(110, {
      bids: [{ price: 109.5, size: 9 }],
      asks: [{ price: 110, size: 1 }],
    })
    expect(value(thin, touched)).toBeNull()
  })

  it('does not apply to instruments without limits or comparable volume', () => {
    const limitUp = [{ metric: 'at-limit-up', op: 'true' }] as const
    expect(conditionsApply(limitUp, 'tse:2330')).toBe(true)
    expect(conditionsApply(limitUp, 'fut:WTX&')).toBe(true)
    expect(conditionsApply(limitUp, 'tse:t00')).toBe(false)
    expect(conditionsApply(limitUp, 'us:AAPL')).toBe(false)
    expect(conditionsApply([{ metric: 'volume', op: 'gte', value: 1 }], 'tse:t00')).toBe(false)
    expect(conditionsApply([{ metric: 'nope', op: 'gte', value: 1 }], 'tse:2330')).toBe(false)
  })
})

describe('samples', () => {
  const id: InstrumentId = 'tse:2330'

  it('keeps today within the window and starts empty on a new day', () => {
    const old = sample(SAMPLE_WINDOW_MS / MIN + 1, 99)
    const recent = sample(1, 100)
    const yesterday = { ...sample(0, 98), t: NOW - 24 * 60 * MIN }
    const next = appendSample(id, [yesterday, old, recent], sampleOf(quote(101), NOW))
    expect(next.map((s) => s.price)).toEqual([100, 101])
    expect(historyFor(id, [yesterday, recent], NOW)).toEqual([recent])
  })

  it('uses the market time zone for the day (a US session spans two Taipei dates)', () => {
    const us: InstrumentId = 'us:AAPL'
    // 2026-12-03 23:00 and 2026-12-04 01:00 Taipei are the same New York trading day.
    const evening = new Date('2026-12-03T23:00:00+08:00').getTime()
    const night = new Date('2026-12-04T01:00:00+08:00').getTime()
    const before = { ...sample(0, 1), t: evening }
    expect(historyFor(us, [before], night)).toEqual([before])
  })
})

describe('K-line metrics', () => {
  const at = Date.parse('2026-12-08T10:00:00+08:00')
  // Four days at 100 before today (dated in Taipei), and today's bar already in the series.
  const daily = {
    date: ['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07', '2026-12-08'],
    high: [100, 100, 100, 100, 999],
    low: [100, 100, 100, 100, 1],
    close: [100, 100, 100, 100, 999],
    volume: [1, 1, 1, 1, 1],
    rescales: [],
  }
  const ma5 = { metric: 'ma-gap', op: 'gte', value: 0, params: { days: 5 } } as const
  const live = quote(105, { time: at })

  it('compute on the daily bars with today as the quote', () => {
    // (100 × 4 + 105) / 5 = 101
    expect(metricValue(ma5, { quote: live, history: [], now: at, daily })).toBeCloseTo(
      105 / 101 - 1,
    )
    expect(conditionHolds(ma5, { quote: live, history: [], now: at, daily })).toBe(true)
  })

  /** `metric` on 40 days of these closes, today being the quote. */
  const on = (
    metric: string,
    closes: readonly number[],
    { params, ...over }: Partial<DailyHistory> & { params?: Record<string, number> } = {},
  ) => {
    const date = closes.map((_, i) =>
      new Date(Date.parse('2026-12-08') - (closes.length - 1 - i) * 86_400_000)
        .toISOString()
        .slice(0, 10),
    )
    const same = [...closes]
    const bars = { date, high: same, low: same, close: same, volume: same, rescales: [], ...over }
    return metricValue(
      { metric, op: 'true', params },
      { quote: quote(closes.at(-1)!, { time: at }), history: [], now: at, daily: bars },
    )
  }
  const flat = Array.from({ length: 40 }, () => 100)

  it('do not take an ex-dividend for a fall', () => {
    const closes = [...flat, 96]
    const rescales = [{ date: '2026-12-08', factor: 0.95 }]
    expect(on('n-day-low', closes)).toBe(true)
    expect(on('n-day-low', closes, { rescales })).toBe(false)
    expect(on('ma-gap', closes)).toBeLessThan(0)
    expect(on('ma-gap', closes, { rescales })).toBeGreaterThan(0)
    expect(on('down-streak', closes)).toBe(1)
    expect(on('down-streak', closes, { rescales })).toBe(0)
  })

  it('do not answer on an ex-dividend day whose reference price is not out', () => {
    // The limits are of a reference price of 95, five below the last close.
    const ex = { prevClose: 100, limitUp: 104.5, limitDown: 85.5 }
    const judged = (rescales: DailyHistory['rescales']) =>
      metricValue(
        { metric: 'n-day-low', op: 'true' },
        {
          quote: quote(94, { time: at, ...ex }),
          history: [],
          now: at,
          daily: {
            date: flat.map((_, i) =>
              new Date(Date.parse('2026-12-07') - (39 - i) * 86_400_000).toISOString().slice(0, 10),
            ),
            high: flat,
            low: flat,
            close: flat,
            volume: flat,
            rescales,
          },
        },
      )
    expect(judged([])).toBeNull()
    expect(judged([{ date: '2026-12-08', factor: 0.95 }])).toBe(true)
  })

  it('read runs, yesterday’s range and the indicators as before', () => {
    expect(on('up-streak', [9, 10, 11, 12, 13])).toBe(4)
    expect(on('up-streak', [9, 10, 11, 12, 12])).toBe(0)
    expect(on('down-streak', [12, 10, 11, 10, 9])).toBe(2)
    expect(on('up-streak', [12, 10, 11, 10, 9])).toBe(0)
    expect(on('prev-high-break', [1, 10, 10.1])).toBe(true)
    expect(on('prev-high-break', [11, 10, 10])).toBe(false)
    expect(on('prev-low-break', [1, 10, 9.9])).toBe(true)
    expect(on('rsi', [1, 2, 3, 4, 5, 6, 7, 8], { params: { period: 6 } })).toBe(100)
    expect(on('rsi', [1, 2, 3], { params: { period: 6 } })).toBeNull()
    // A slide keeps K below D; a jump to the top of the range lifts K above D, on that day only.
    const slide = [...flat.slice(20), ...Array.from({ length: 12 }, (_, i) => 100 - i)]
    expect(on('kd-golden', [...slide, 99])).toBe(true)
    expect(on('kd-dead', [...slide, 99])).toBe(false)
    expect(on('kd-golden', [...slide, 99, 100])).toBe(false)
    expect(on('kd-golden', [...slide.slice(-12), 99])).toBeNull()
    const swings = Array.from({ length: 19 }, (_, i) => (i % 2 === 0 ? 9 : 11))
    expect(on('bb-upper', [...swings, 10.5])).toBe(false)
    expect(on('bb-upper', [...swings, 14])).toBe(true)
    expect(on('bb-lower', [...swings, 6])).toBe(true)
    expect(on('bb-upper', swings.slice(0, 10))).toBeNull()
  })

  it('never hold before the bars are there', () => {
    expect(metricValue(ma5, { quote: live, history: [], now: at })).toBeNull()
    expect(conditionHolds(ma5, { quote: live, history: [], now: at, daily: null })).toBe(false)
  })

  it('say which history their conditions need', () => {
    expect([...dataNeeded([ma5, { metric: 'price', op: 'gte', value: 1 }])]).toEqual(['daily'])
    expect([...dataNeeded([{ metric: 'volume-ratio', op: 'gte', value: 2 }])]).toEqual(['intraday'])
    expect(dataNeeded([{ metric: 'change', op: 'gte', value: 0.01 }]).size).toBe(0)
  })
})
