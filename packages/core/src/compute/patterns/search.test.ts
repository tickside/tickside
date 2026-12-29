import { describe, expect, it } from 'vitest'

import type { StockHistory } from '../stock-features/history'
import { barsOf, hourlyReader, weekly } from './bars'
import { chartsOn, search } from './search'

const DAY = 86_400_000
/** From Monday 2026-01-05, weekdays only. */
const weekdays = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    new Date(Date.UTC(2026, 0, 5) + (Math.floor(i / 5) * 7 + (i % 5)) * DAY)
      .toISOString()
      .slice(0, 10),
  )
const history = (close: number[], date = weekdays(close.length)): StockHistory => ({
  prices: {
    date,
    open: close.map((c) => c - 1),
    high: close.map((c) => c + 2),
    low: close.map((c) => c - 3),
    close,
    volume: close.map((_, i) => i + 1),
  },
})
const count = (n: number) => Array.from({ length: n }, (_, i) => 100 + i)

describe('weekly', () => {
  it('makes one bar of each week, the last as far as it goes', () => {
    const weeks = weekly(barsOf(history(count(12)).prices!)!)
    expect(weeks.date).toEqual(['2026-01-09', '2026-01-16', '2026-01-20'])
    expect([...weeks.open]).toEqual([99, 104, 109])
    expect([...weeks.high]).toEqual([106, 111, 113])
    expect([...weeks.low]).toEqual([97, 102, 107])
    expect([...weeks.close]).toEqual([104, 109, 111])
    expect([...weeks.volume]).toEqual([15, 40, 23])
  })
})

const at = (time: string, close: number) => {
  const bar = { open: close, high: close, low: close, close, volume: 1 }
  return { ...bar, time: Date.parse(`${time}:00+08:00`) / 1000 }
}

describe('hourlyReader', () => {
  it('dates bars by the minute, on the price scale of the last', () => {
    const candles = [
      at('2026-12-17T13:30', 10),
      at('2026-12-18T10:00', 5),
      at('2026-12-18T11:00', 6),
    ]
    const event = { code: '1101', date: '2026-12-18', before: 10, reference: 5 }
    const bars = hourlyReader()(candles, [event])!
    expect(bars.date).toEqual(['2026-12-17 13:30', '2026-12-18 10:00', '2026-12-18 11:00'])
    expect([...bars.close]).toEqual([5, 5, 6])
  })
})

describe('chartsOn', () => {
  it('ends each at the day asked about, and leaves out who did not trade on it', () => {
    const dates = weekdays(30)
    const stocks = new Map([
      ['1101', history(count(30))],
      ['1102', history(count(29), dates.slice(0, 29))],
      ['1103', history(count(5), dates.slice(24, 29))],
    ])
    const then = chartsOn(stocks, dates[28]!)
    expect([...then.keys()]).toEqual(['1101', '1102'])
    expect(then.get('1101')!.bars.close.at(-1)).toBe(128)
    expect(then.get('1101')!.bars.date.at(-1)).toBe(dates[28])
    expect([...chartsOn(stocks, dates[29]!).keys()]).toEqual(['1101'])
  })

  it('cannot do without opening prices', () => {
    const { date, high, low, close, volume } = history(count(30)).prices!
    const without = new Map([['1101', { prices: { date, high, low, close, volume } }]])
    expect(chartsOn(without, date.at(-1)!).size).toBe(0)
  })
})

describe('search', () => {
  it('lists the best first, and only those found', () => {
    const stocks = new Map([
      ['1101', history(count(30))],
      ['1102', history(count(30).map((c) => c + 10))],
      ['1103', history(count(30).map((c) => c + 5))],
    ])
    const hits = search(chartsOn(stocks, weekdays(30)[29]!), ({ bars }) => {
      const last = bars.close.at(-1)!
      return last > 130 ? { score: last, from: 0, lines: [], stage: null } : null
    })
    expect(hits.map(({ code }) => code)).toEqual(['1102', '1103'])
  })
})
