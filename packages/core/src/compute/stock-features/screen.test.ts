import { describe, expect, it } from 'vitest'

import type { MarketDay } from '../../domain/market-day'
import { backtest, isSignal, type BacktestResult } from './backtest'
import type { Condition } from './condition'
import type { StockHistory } from './history'
import { daysNeeded, holds, valueOn } from './condition'
import { FEATURES, slotsOf } from './features'
import { marketHistories, pricesOf, screen, screenAll, tradedRows } from './screen'

const dateOf = (n: number) =>
  new Date(Date.UTC(2026, 0, 1) + n * 86_400_000).toISOString().slice(0, 10)

/** One exchange's days from each code's closes; `NaN` for no trade. */
const market = (closes: Record<string, number[]>): MarketDay[] => {
  const codes = Object.keys(closes)
  return Array.from({ length: closes[codes[0]!]!.length }, (_, n) => {
    const column = Float64Array.from(codes, (code) => closes[code]![n]!)
    return {
      venue: 'tse',
      date: dateOf(n),
      codes,
      open: column,
      high: column,
      low: column,
      close: column,
      volume: column,
      turnover: column,
    }
  })
}
const flat = (n: number, last: number) => [...Array.from({ length: n - 1 }, () => 100), last]
const rose = { feature: 'above-ma', slots: { days: 20 } }

const least = (lots: number) => ({ feature: 'average-volume', slots: { days: 5, lots } })

describe('screen', () => {
  it('tells those that meet the condition from those it cannot tell of', () => {
    const days = market({
      1101: flat(30, 110),
      1102: flat(30, 90),
      1103: flat(30, NaN),
      1104: [...Array.from({ length: 25 }, () => NaN), 100, 100, 100, 100, 110],
      '0050': flat(30, 110),
    })
    expect(screen(marketHistories(days, []), dateOf(29), rose)).toEqual({
      date: dateOf(29),
      codes: ['1101'],
      unknown: ['1103', '1104'],
    })
    // Not knowing is not meeting the opposite either.
    expect(screen(marketHistories(days, []), dateOf(29), { not: rose }).codes).toEqual(['1102'])
  })

  it('counts volume in lots, though the exchanges give shares', () => {
    const days = market({ 1101: flat(30, 110) }).map((day) => ({
      ...day,
      volume: Float64Array.from([499_000]),
    }))
    const met = (lots: number) => screen(marketHistories(days, []), dateOf(29), least(lots)).codes
    expect(met(499)).toEqual(['1101'])
    expect(met(500)).toEqual([])
  })

  it('adjusts each stock by its own events, and joins other data in one question', () => {
    const days = market({ 1101: flat(30, 96), 1102: flat(30, 96) })
    const event = { code: '1101', date: dateOf(29), before: 100, reference: 95 }
    const histories = marketHistories(days, [event])
    expect(screen(histories, dateOf(29), rose).codes).toEqual(['1101'])
    const bought = { all: [rose, { feature: 'foreign-buy-run' }] }
    const flows = (nets: number[]): StockHistory => ({
      institutional: { date: [27, 28, 29].map(dateOf), foreign: nets, trust: [0, 0, 0] },
    })
    expect(screen(histories, dateOf(29), bought, () => flows([5, 5, 5])).codes).toEqual(['1101'])
    expect(screen(histories, dateOf(29), bought, () => flows([5, -5, 5])).codes).toEqual([])
    expect(screen(histories, dateOf(29), bought).unknown).toEqual(['1101'])
  })
})

describe('screenAll', () => {
  const days = market({
    1101: flat(30, 110),
    1102: flat(30, 90),
    1103: flat(30, NaN),
    1104: [...Array.from({ length: 28 }, () => NaN), 100, 110],
  })
  const stocks = new Map([...marketHistories(days, [])].map(([code, h]) => [code, pricesOf(h)]))
  const up = { metric: 'change', op: '>', than: 0 } as const

  it('asks for all of them at once, and says how many meet each', () => {
    expect(screenAll(stocks, dateOf(29), [rose, up])).toEqual({
      date: dateOf(29),
      codes: ['1101'],
      // 1104 rose, but is too new for an average; 1103 did not trade.
      unknown: ['1103', '1104'],
      alone: [1, 2],
      allBut: [[], []],
    })
    // One that fails is out, whatever is not known of the rest.
    expect(screenAll(stocks, dateOf(29), [rose, { not: up }]).unknown).toEqual(['1103'])
    expect(screenAll(stocks, dateOf(29), []).codes).toEqual([])
  })

  it('says what each condition alone keeps out, never one that could not be told', () => {
    const fell = { metric: 'change', op: '<', than: 0 } as const
    // 1101 rose above its average, 1102 fell below; of 1104 the average is not known.
    expect(screenAll(stocks, dateOf(29), [rose, fell]).allBut).toEqual([['1102'], ['1101']])
    expect(screenAll(stocks, dateOf(29), [rose, fell, { not: up }]).allBut).toEqual([
      ['1102'],
      [],
      [],
    ])
  })

  it('lists those found by what they traded, with the adjusted change', () => {
    const last = { ...days.at(-1)!, turnover: Float64Array.from([5, 9, 0, 7]) }
    const own = new Map(stocks)
    const event = { code: '1102', date: dateOf(29), before: 100, reference: 80 }
    own.set('1102', pricesOf(marketHistories(days, [event]).get('1102')!))
    const rows = tradedRows(last, own, ['1101', '1102', '1103'])
    expect(rows.map(({ code, turnover }) => [code, turnover])).toEqual([
      ['1102', 9],
      ['1101', 5],
    ])
    // 90 after a reference price of 80, not a fall from 100.
    expect(rows[0]!.change).toBeCloseTo(0.125, 10)
  })

  it('tells a close at the limit, from the reference price of the day', () => {
    const closes = {
      // 66.4 × 0.9 = 59.76, within which the last tick is 59.8.
      2468: [...flat(29, 66.4).fill(66.4), 59.8],
      2469: [...flat(29, 66.4).fill(66.4), 59.9],
      8374: [...flat(29, 68.3).fill(68.3), 75.1],
      // Ex-dividend, from 80: 88 is the limit though it fell from 100.
      1102: flat(30, 88),
      // Fifth day listed, without limits, and the sixth.
      6001: [...Array.from({ length: 25 }, () => NaN), 100, 100, 100, 100, 110],
      6002: [...Array.from({ length: 24 }, () => NaN), 100, 100, 100, 100, 100, 110],
    }
    const all = market(closes)
    const event = { code: '1102', date: dateOf(29), before: 100, reference: 80 }
    const own = new Map(
      [...marketHistories(all, [event])].map(([code, daily]) => [code, pricesOf(daily)]),
    )
    const limits = tradedRows(all.at(-1)!, own, own.keys()).map((row) => [row.code, row.limit])
    expect(Object.fromEntries(limits)).toEqual({
      2468: 'limit-down',
      2469: null,
      8374: 'limit-up',
      1102: 'limit-up',
      6001: null,
      6002: 'limit-up',
    })
  })

  it('goes by both reference prices of a day new shares are sold on', () => {
    // 2442 on 2026-01-06: limits 27.25 and 21.75. 1312 on 2026-06-11: 14.70 and 11.90.
    const events = [
      { code: '2442', date: dateOf(29), before: 24.8, reference: 24.12, dividendsOnly: 24.8 },
      { code: '1312', date: dateOf(29), before: 13.2, reference: 13.4, dividendsOnly: 13.2 },
    ]
    const closing = (closes: Record<string, number>) => {
      const all = market({
        2442: [...flat(29, 24.8).fill(24.8), closes['2442']!],
        1312: [...flat(29, 13.2).fill(13.2), closes['1312']!],
      })
      const own = new Map(
        [...marketHistories(all, events)].map(([code, daily]) => [code, pricesOf(daily)]),
      )
      const rows = tradedRows(all.at(-1)!, own, own.keys(), events)
      return Object.fromEntries(rows.map(({ code, limit }) => [code, limit]))
    }
    expect(closing({ 2442: 27.25, 1312: 14.7 })).toEqual({ 2442: 'limit-up', 1312: 'limit-up' })
    expect(closing({ 2442: 21.75, 1312: 11.9 })).toEqual({ 2442: 'limit-down', 1312: 'limit-down' })
    // Where the limits of a single reference price would be.
    expect(closing({ 2442: 26.5, 1312: 14.5 })).toEqual({ 2442: null, 1312: null })
  })

  it('tells the limit of a day before a later ex-dividend', () => {
    const all = market({ 8374: [...flat(29, 68.3).fill(68.3), 75.1, 70] })
    const event = { code: '8374', date: dateOf(30), before: 75.1, reference: 72.33 }
    const own = new Map(
      [...marketHistories(all, [event])].map(([code, daily]) => [code, pricesOf(daily)]),
    )
    expect(tradedRows(all[29]!, own, ['8374'], [event])[0]!.limit).toBe('limit-up')
  })
})

/** Restless enough that no metric is stuck, as a flat series would leave RSI. */
const walk = (n: number): StockHistory => {
  const close = Array.from({ length: n }, (_, i) => 100 + 9 * Math.sin(i * 1.7) + (i % 7))
  const date = close.map((_, i) => dateOf(i))
  const [high, low] = [close.map((v) => v + 1), close.map((v) => v - 1)]
  const open = close.map((v, i) => close[i - 1] ?? v)
  return { prices: { date, open, high, low, close, volume: close.map((v) => v * 10) } }
}
const parts = (condition: Condition): Condition[] => {
  if ('all' in condition) return condition.all.flatMap(parts)
  if ('within' in condition) {
    return parts(condition.of).map((of) => ({ within: condition.within, of }))
  }
  if (!('feature' in condition)) return [condition]
  const feature = FEATURES.get(condition.feature)!
  return parts(feature.when(slotsOf(feature, condition.slots)))
}

/** What it comes down to, so that a part that fails does not hide what another still lacks. */
const verdicts = (feature: string, n: number) =>
  parts({ feature }).map((one) => holds(one, walk(n), dateOf(n - 1)))

const high = (days: number) => daysNeeded({ feature: 'new-high', slots: { days } })

describe('daysNeeded', () => {
  const onPrices = [...FEATURES.values()].filter(({ id }) => daysNeeded({ feature: id }) > 0)

  it.each(onPrices.map(({ id }) => id))('is enough to judge %s', (feature) => {
    expect(verdicts(feature, daysNeeded({ feature }))).not.toContain(null)
  })
  it.each(['above-ma', 'new-high', 'rising-days', 'band-upper', 'kd-golden'])(
    'is no more than %s takes',
    (feature) => {
      expect(verdicts(feature, daysNeeded({ feature }) - 1)).toContain(null)
    },
  )
  it.each([
    // A run is followed no further than it is asked for; what is ordinary takes 60 days to tell.
    ['foreign-buy-run', { days: 3, times: 0 }, 3],
    ['trust-sell-run', { days: 5, times: 0 }, 5],
    ['foreign-buy-run', { days: 3 }, 60],
    ['foreign-buy-turn', { days: 5, times: 0 }, 6],
    ['foreign-buy-turn', { days: 5 }, 60],
    ['trust-buy-record', { days: 20 }, 20],
    ['total-buy-share', { days: 5 }, 5],
  ])('takes no more days of institutional trading for %s %o than it reads', (feature, slots, n) => {
    const condition = { feature, slots }
    expect(daysNeeded(condition, 'institutional')).toBe(n)
    const on = (days: number) => {
      const date = Array.from({ length: days }, (_, i) => dateOf(i))
      const nets = date.map((_, i) => (i === days - 1 ? 50 : (i % 2 ? 9 : -9) * (i + 1)))
      const volume = date.map(() => 1000)
      const exact = { foreign: nets, trust: nets, total: nets, volume }
      const institutional = { date, foreign: nets, trust: nets, exact }
      return holds(condition, { institutional }, date.at(-1)!)
    }
    expect(on(n)).not.toBeNull()
    expect(on(n)).toBe(on(200))
  })
  it.each([14, 40, 60])('is enough for RSI of %i not to change with more days', (period) => {
    const rsi = { metric: 'rsi', params: { period } }
    const n = daysNeeded({ ...rsi, op: '>', than: 0 })
    // It fell for long before it went up and down: what it starts from matters.
    const closes = Array.from({ length: 600 }, (_, i) =>
      i < 600 - period * 2 ? 1000 - i : 400 + ((i * 7) % 11),
    )
    const on = (days: number) => {
      const close = closes.slice(-days)
      const date = close.map((_, i) => dateOf(i))
      const prices = { date, high: close, low: close, close, volume: close }
      return valueOn(rsi, { prices }, date.at(-1)!)!
    }
    expect(Math.abs(on(n) - on(600))).toBeLessThan(1)
    // As few as it can be worked out from say something else.
    expect(Math.abs(on(period + 1) - on(600))).toBeGreaterThan(1)
  })
  it.each(['macd-dif', 'macd-signal'])(
    'is enough for %s not to change with more days',
    (metric) => {
      const n = daysNeeded({ metric, op: '>', than: 0 })
      // It stopped falling thirty days ago, and the averages are still coming down.
      const on = (days: number) => {
        const close = Array.from({ length: 400 }, (_, i) => Math.max(100, 470 - i)).slice(-days)
        const date = close.map((_, i) => dateOf(i))
        const prices = { date, high: close, low: close, close, volume: close }
        return valueOn({ metric }, { prices }, date.at(-1)!)!
      }
      expect(Math.abs(on(n) - on(400))).toBeLessThan(0.01)
      expect(Math.abs(on(35) - on(400))).toBeGreaterThan(0.1)
    },
  )
  it.each([5, 9, 30, 60])('grows with the period of KD: %i', (period) => {
    const known = { metric: 'kd-k', params: { period }, op: '>', than: -1 } as const
    const n = daysNeeded(known)
    expect(n).toBe(period + 20)
    expect(holds(known, walk(n), dateOf(n - 1))).toBe(true)
    expect(holds(known, walk(n - 1), dateOf(n - 2))).toBeNull()
  })
  it('asks for all of a year, though it makes do with a few days fewer', () => {
    // With 240 there, some of a year's highs are not: more days would change the answer.
    expect([high(245), high(250)]).toEqual([245, 250])
    const year = { feature: 'new-high', slots: { days: 250 } }
    expect(holds(year, walk(240), dateOf(239))).not.toBe(null)
    expect(holds(year, walk(239), dateOf(238))).toBe(null)
  })

  it('counts the days looked back, and only of the data asked about', () => {
    const above = { feature: 'above-ma', slots: { days: 20 } }
    expect(daysNeeded(above)).toBe(20)
    expect(daysNeeded({ before: 3, of: above })).toBe(23)
    expect(daysNeeded({ lasting: 10, of: { before: 1, of: above } })).toBe(30)
    expect(daysNeeded({ all: [above, { feature: 'new-high', slots: { days: 60 } }] })).toBe(60)
    expect(daysNeeded({ feature: 'foreign-buy-run' })).toBe(0)
    expect(daysNeeded({ feature: 'from a newer version' })).toBe(0)
  })
})

/** `n` stocks drifting together; one in ten jumps above its average and then gains `after`. */
const drifting = (after: number): StockHistory[] =>
  Array.from({ length: 40 }, (__, s) => {
    const close: number[] = []
    for (let i = 0; i < 80; i++) {
      const jumps = s % 10 === 0 && i === 40 + s
      const gains = s % 10 === 0 && i > 41 + s && i <= 46 + s
      const step = 1.001 * (jumps ? 1.1 : 1) * (gains ? 1 + after : 1)
      close.push((close[i - 1] ?? 100) * step)
    }
    const date = close.map((_, i) => dateOf(i))
    return { prices: { date, high: close, low: close, close, volume: close } }
  })

describe('backtest', () => {
  const days = Array.from({ length: 80 }, (_, i) => dateOf(i))
  const jumped = { metric: 'change', op: '>' as const, than: 0.05 }

  it('measures what followed over the market’s own mean, from the close of the day after', () => {
    const [result] = backtest(drifting(0.01), days, jumped, [5])
    expect(result).toMatchObject({ horizon: 5, events: 4, days: 4 })
    const gained = 1.001 ** 5 * (1.01 ** 5 - 1)
    // The one that gained is itself a fortieth of the market.
    expect(result!.excess).toBeCloseTo((gained * 39) / 40, 6)
    expect(backtest(drifting(0), days, jumped, [5])[0]!.excess).toBeCloseTo(0, 9)
  })

  it('finds nothing in a condition every stock meets, though one of them soars', () => {
    const everyone = drifting(0.05).map((history): StockHistory => ({
      ...history,
      institutional: { date: days, foreign: days.map((_, i) => (i < 40 ? -1 : 1)), trust: [] },
    }))
    const [result] = backtest(everyone, days, { metric: 'flow', op: '>', than: 0 }, [5])
    expect(result).toMatchObject({ events: 40, days: 1 })
    expect(result!.excess).toBeCloseTo(0, 9)
  })

  it('calls a signal only what beats chance and cost, before and since', () => {
    const good: BacktestResult = {
      horizon: 5,
      events: 900,
      days: 200,
      excess: 0.02,
      halves: [0.03, 0.01],
      t: 3.5,
    }
    const judge = (over: Partial<BacktestResult>) => isSignal({ ...good, ...over })
    expect(judge({})).toBe(true)
    expect(judge({ excess: -0.02, halves: [-0.03, -0.01], t: -3.5 })).toBe(true)
    expect(judge({ t: 2.5 })).toBe(false)
    expect(judge({ excess: 0.004, halves: [0.004, 0.004] })).toBe(false)
    expect(judge({ halves: [0.05, -0.01] })).toBe(false)
    expect(judge({ days: 30 })).toBe(false)
  })
})
