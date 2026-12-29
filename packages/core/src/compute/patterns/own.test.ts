import { describe, expect, it } from 'vitest'

import type { Candle } from '../../domain/candle'
import { between, follow } from './fixtures'
import { ownPatterns, type OwnChart } from './own'
import { PATTERN_BY_ID } from './patterns'

const DAY = 86_400
/** Monday 2026-01-05, 13:30 in Taipei. */
const START = Date.parse('2026-01-05T13:30:00+08:00') / 1000
/** On weekdays only. */
const candles = (close: ArrayLike<number>, reach = 0.2): Candle[] =>
  Array.from(close, (price, i) => ({
    time: START + (Math.floor(i / 5) * 7 + (i % 5)) * DAY,
    open: price,
    high: price + reach,
    low: price - reach,
    close: price,
    volume: 1000,
  }))
const dateOf = ({ time }: Candle) => new Date(time * 1000).toISOString().slice(0, 10)
const look = (shown: readonly Candle[], more: Partial<OwnChart> = {}) =>
  ownPatterns({
    period: 'd',
    timeZone: 'Asia/Taipei',
    shown,
    finished: shown,
    rescales: [],
    strictness: 'normal',
    ...more,
  })
const ids = (own: ReturnType<typeof look>) => own!.found.map(({ pattern }) => pattern.id)
const W = PATTERN_BY_ID.get('double-bottom')!.icon[0]!
const bottom = candles(follow(W, 60, { before: 20 }).close)

describe('ownPatterns', () => {
  it('finds what the bars end in, and draws it where the bars are', () => {
    const own = look(bottom)!
    const { match } = own.found.find(({ pattern }) => pattern.id === 'double-bottom')!
    const line = own.trace(match.lines[0]!)
    expect(line).toHaveLength(bottom.length)
    expect(line.findIndex((price) => price !== null)).toBe(match.from)
    expect(own.candleAt(match.from)).toBe(match.from)
    // Drawn through closes, so at each of its points it is the close.
    for (const { i } of match.lines[0]!) expect(line[i]).toBeCloseTo(bottom[i]!.close)
    // Halfway between two of them it is halfway.
    const [a, b] = [match.lines[0]![0]!, match.lines[0]![1]!]
    expect(line[a.i + 1]).toBeCloseTo(a.price + (b.price - a.price) / (b.i - a.i))
  })

  it('goes by the bars that are over, and leaves the one still forming without a line', () => {
    const forming = { ...bottom.at(-1)!, time: bottom.at(-1)!.time + 3 * DAY, close: 1, low: 1 }
    const own = look([...bottom, forming], { finished: bottom })!
    expect(ids(own)).toEqual(ids(look(bottom)))
    expect(own.last).toBe(dateOf(bottom.at(-1)!))
    const line = own.trace(own.found[0]!.match.lines[0]!)
    expect(line.at(-1)).toBeNull()
    expect(line.at(-2)).not.toBeNull()
  })

  it('looks past an ex-dividend, and draws at the prices the chart has', () => {
    const at = 50
    const date = dateOf(bottom[at]!)
    // Traded a quarter higher until the day it went ex.
    const traded = bottom.map((bar, i) =>
      i < at
        ? {
            ...bar,
            open: bar.open / 0.8,
            high: bar.high / 0.8,
            low: bar.low / 0.8,
            close: bar.close / 0.8,
          }
        : bar,
    )
    expect(ids(look(traded))).not.toContain('double-bottom')
    const own = look(traded, { rescales: [{ date, factor: 0.8 }] })!
    expect(ids(own)).toEqual(ids(look(bottom)))
    const { match } = own.found.find(({ pattern }) => pattern.id === 'double-bottom')!
    const line = own.trace(match.lines[0]!)
    const turns = match.lines[0]!.map(({ i }) => i)
    expect(turns.some((i) => i < at) && turns.some((i) => i >= at)).toBe(true)
    for (const i of turns) expect(line[i]).toBeCloseTo(traded[i]!.close)
  })

  it('makes weeks of the days, and puts them on the weeks of the chart', () => {
    const weeks = follow(W, 26, { before: 14 }).close
    // Each day of a week closes as the week does.
    const days = candles(
      Array.from(weeks, (close) => Array.from({ length: 5 }, () => close)).flat(),
    )
    const own = (day: number) => {
      const older = { ...days[0]!, time: days[0]!.time - 7 * DAY }
      // The chart goes further back than the days do, and dates a week by one of its days.
      const shown = [older, ...days.filter((_, i) => i % 5 === day)]
      return look(shown, { period: 'w', finished: days })!
    }
    for (const day of [0, 4]) {
      const { found, trace, candleAt } = own(day)
      const { match } = found.find(({ pattern }) => pattern.id === 'double-bottom')!
      expect(candleAt(match.from)).toBe(match.from + 1)
      for (const { i, price } of match.lines[0]!) {
        expect(trace(match.lines[0]!)[i + 1]).toBeCloseTo(price)
        expect(price).toBeCloseTo(weeks[i]!)
      }
    }
  })

  it('puts the nearest to its price first, what has none after, and single lines last', () => {
    const own = look(candles(between([130, 130], [100, 125], { length: 81, times: 9 }).close))!
    const stages = own.found.map(({ pattern, match: { stage } }) => [pattern.id, stage?.past])
    expect(stages).toEqual([
      ['round-top', 0],
      ['high-rest', 0],
      ['triangle-ascending', 0],
      // Nearer than all of them, but most stocks have one.
      ['trend-up', 0],
    ])
    const togo = own.found.map(({ match }) => match.stage!.gap)
    expect(togo[0]).toBeLessThan(togo[1]!)
    expect(togo[1]).toBeLessThan(togo[2]!)
    expect(togo[3]).toBeLessThan(togo[0]!)
    // Past its price, however far, is before what is right at it; a V has no price.
    const cup = PATTERN_BY_ID.get('cup-handle')!.icon[0]!
    const past = look(candles(follow(cup, 40, { before: 30 }).close))!
    expect(ids(past)).toEqual(['flag-up', 'cup-handle', 'high-rest', 'round-bottom', 'v-bottom'])
    const [flag, near] = past.found.map(({ match }) => match.stage!)
    expect(-flag!.gap).toBeGreaterThan(near!.gap)
  })

  it('dates minutes by the minute, so that a day going ex is told from the one before', () => {
    const hours = bottom.map((bar, i) => ({ ...bar, time: START + i * 3600 }))
    expect(look(hours, { period: '60m' })!.last).toBe('2026-01-08 20:30')
  })

  it('sees nothing in a dozen bars', () => {
    expect(look(bottom.slice(0, 12))).toBeNull()
    expect(look(bottom.slice(0, 13))).not.toBeNull()
  })
})
