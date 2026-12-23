import { describe, expect, it } from 'vitest'

import type { Candle } from '../domain/candle'
import type { InstrumentId } from '../domain/instrument'
import {
  dailyMoves,
  relativeMove,
  relativeReferenceOf,
  sectorShares,
  type DailyMoves,
  type RelativeMove,
} from './relative-move'
import { holds } from './stock-features/condition'
import { findFeatures, priceDay } from './stock-features/find'
import { dailyHistory } from './stock-features/history'

const TZ = 'Asia/Taipei'
const dateOf = (n: number) =>
  new Date(Date.UTC(2026, 0, 1) + n * 86_400_000).toISOString().slice(0, 10)
/** Repeatable noise in [-1, 1]; each `seed` its own. */
const noise = (seed: number, n: number) => {
  const x = Math.sin(seed * 127.1 + n * 311.7) * 43758.5453
  return 2 * (x - Math.floor(x)) - 1
}
const DAYS = 62
const moves = (id: InstrumentId, of: (n: number) => number, turnover = 1): DailyMoves => ({
  id,
  returns: new Map(Array.from({ length: DAYS }, (_, n) => [dateOf(n), of(n)])),
  turnover,
})

const market = (n: number) => 0.01 * noise(1, n)
const sector = (n: number) => market(n) + 0.01 * noise(2, n)
const INDEX = moves('tse:t00', market)
const PEERS = Array.from({ length: 25 }, (_, i) =>
  moves(`tse:90${10 + i}`, (n) => sector(n) + 0.0001 * noise(10 + i, n), 100 - i),
)
/** Half of the market, all of what its sector adds, and up to 0.2% of its own. */
const own = moves('tse:2454', (n) => 0.5 * sector(n) + 0.002 * noise(3, n), 1000)
const today = (index: number, peers: number, date = dateOf(DAYS)) =>
  Object.fromEntries(
    [INDEX, ...PEERS].map(({ id }) => [id, { date, ratio: id === 'tse:t00' ? index : peers }]),
  )
const judged = (ratio: number) => ({ ratio, since: dateOf(DAYS - 1), date: dateOf(DAYS) })

/** Fails the test when there was no comparison. */
function compared(move: ReturnType<typeof relativeMove>): RelativeMove {
  if (move === null || move === 'waiting') throw new Error(`not compared: ${move}`)
  return move
}
const relativeReference = (
  stock: DailyMoves,
  index: DailyMoves,
  group: { name: string; members: readonly DailyMoves[] } | null,
) =>
  relativeReferenceOf(
    sectorShares([stock, ...(group?.members ?? [])], index, group?.name ?? null),
    stock.id,
  )

describe('sectorShares', () => {
  const reference = relativeReference(own, INDEX, { name: '半導體', members: PEERS })!

  it('finds the stock’s usual share of each, for either of the last two days', () => {
    expect(reference.bases.map(({ date }) => date)).toEqual([dateOf(DAYS - 2), dateOf(DAYS - 1)])
    expect(reference.bases[1]!.peers).toBeCloseTo(0.5, 1)
    expect(reference.bases[1]!.market).toBeCloseTo(0, 1)
    expect(reference.bases[1]!.deviation).toBeLessThan(0.002)
  })

  it('compares with the twenty most traded others, never with the stock itself', () => {
    expect(reference.peers).toEqual(PEERS.slice(0, 20).map(({ id }) => id))
  })

  it('falls back on the market alone without enough peers', () => {
    const alone = relativeReference(own, INDEX, { name: '水泥', members: PEERS.slice(0, 3) })!
    expect(alone).toMatchObject({ sector: null, peers: [] })
    expect(alone.bases[1]!.peers).toBe(0)
    expect(alone.bases[1]!.market).toBeCloseTo(0.5, 0)
    expect(relativeMove(alone, today(0.01, 0), judged(0))).toMatchObject({ peers: null })
  })

  it('compares TSMC with its peers alone, as it leads the index it is in', () => {
    const tsmc = relativeReference({ ...own, id: 'tse:2330' }, INDEX, {
      name: '半導體',
      members: PEERS,
    })!
    expect(tsmc.bases[1]!.market).toBe(0)
    expect(tsmc.bases[1]!.peers).toBeCloseTo(0.5, 1)
    // It fell alone and took the index along: its own doing.
    const fell = compared(relativeMove(tsmc, today(-0.02, 0), judged(-0.05)))
    expect(fell.expected).toBeCloseTo(0, 6)
    // Not among what it is said to be compared with.
    expect(fell.market).toBeNull()
  })

  it('has no answer for a stock listed too recently', () => {
    const young = { ...own, returns: new Map([...own.returns].slice(-40)) }
    expect(relativeReference(young, INDEX, null)).toBeNull()
  })
})

describe('relativeMove', () => {
  const reference = relativeReference(own, INDEX, { name: '半導體', members: PEERS })!

  it('leaves what the companions do not account for', () => {
    const fell = compared(relativeMove(reference, today(-0.02, -0.03), judged(-0.015)))
    expect(fell.excess).toBeCloseTo(0, 2)
    expect(fell.times).toBeLessThan(2.5)
    const rose = compared(relativeMove(reference, today(-0.02, -0.03), judged(0.01)))
    expect(rose.excess).toBeCloseTo(0.025, 2)
    expect(rose.times).toBeGreaterThan(10)
  })

  it('waits for the companions of that day', () => {
    expect(relativeMove(reference, today(0, 0, dateOf(DAYS - 1)), judged(0))).toBe('waiting')
    expect(relativeMove(reference, { 'tse:t00': today(0, 0)['tse:t00']! }, judged(0))).toBe(
      'waiting',
    )
  })

  it('has nothing to compare a move over a week’s halt with', () => {
    const halted = { ...judged(0), since: dateOf(DAYS - 6) }
    expect(relativeMove(reference, today(0, 0), halted)).toBeNull()
  })

  it('judges the history’s last day by its own companions, once quotes are cleared', () => {
    const last = DAYS - 1
    const day = { since: dateOf(last - 1), date: dateOf(last) }
    const move = compared(relativeMove(reference, null, { ...day, ratio: 0.1 }))
    expect(move.market).toBeCloseTo(market(last), 7)
    expect(move.peers).toBeCloseTo(sector(last), 3)
    expect(relativeMove(reference, null, judged(0))).toBeNull()
  })
})

describe('dailyMoves', () => {
  const bars = (closes: Record<number, number>) =>
    Object.entries(closes).map(([n, close]): Candle => ({
      time: Date.parse(`${dateOf(Number(n))}T09:00:00+08:00`) / 1000,
      open: close,
      high: close,
      low: close,
      close,
      volume: 10,
    }))
  const event = (n: number, before: number, reference: number) => ({
    code: '2330',
    date: dateOf(n),
    before,
    reference,
  })
  const DATES = [0, 1, 2, 3].map(dateOf)

  it('does not read an ex-dividend as a fall, nor two events of a day as one', () => {
    const days = bars({ 0: 100, 1: 100, 2: 47.5 })
    const events = [event(2, 100, 95), event(2, 95, 47.5)]
    const { returns, turnover } = dailyMoves('tse:2330', days, events, TZ, DATES)
    expect([...returns]).toEqual([
      [dateOf(1), 0],
      [dateOf(2), 0],
    ])
    expect(turnover).toBe(1475)
  })

  it('leaves out a move over days without a trade, and the dividend among them', () => {
    const { returns } = dailyMoves(
      'tse:2330',
      bars({ 0: 100, 2: 95, 3: 95.95 }),
      [event(1, 100, 95)],
      TZ,
      DATES,
    )
    expect([...returns.keys()]).toEqual([dateOf(3)])
  })
})

describe('a day’s features with a relative reference', () => {
  // 100 and 101 by turns, last at 101.
  const history = dailyHistory(
    Array.from({ length: 300 }, (_, i): Candle => {
      const close = 100 + (i % 2)
      const time = Date.parse(`${dateOf(i - 300 + DAYS)}T09:00:00+08:00`) / 1000
      return { time, open: close, high: close, low: close, close, volume: 100 }
    }),
    [],
    TZ,
  )!
  const shares = {
    index: 'tse:t00' as const,
    sector: null,
    peers: [],
    bases: [{ date: dateOf(DAYS - 1), market: 1, peers: 0, deviation: 0.01 }],
    last: null,
  }
  const WANTED = [
    'against-market-up',
    'against-market-down',
    'stronger-than-market',
    'weaker-than-market',
    'falling-less',
    'rising-less',
  ].map((feature) => ({ feature }))
  const LOW = { feature: 'new-low', slots: { days: 250 }, quiet: 20 }
  /** The features found, and whether the day was mostly the market's fall. */
  const read = (day: NonNullable<ReturnType<typeof priceDay>>) => ({
    date: day.date,
    found: findFeatures(day.history, [...WANTED, LOW]).map(({ id }) => id),
    follows: holds({ feature: 'falling-with-market' }, day.history, day.date),
  })
  const judge = (price: number, index: number) =>
    read(
      priceDay(
        history,
        {
          quote: {
            price,
            prevClose: 101,
            high: price,
            low: price,
            volume: 100,
            limitUp: null,
            limitDown: null,
          },
          day: dateOf(DAYS),
        },
        { listed: true, relative: { reference: shares, today: today(index, 0) } },
      )!,
    )

  it('leaves out a large move the market made, and marks what came of it', () => {
    expect(judge(95.95, -0.05)).toMatchObject({ found: ['new-low'], follows: true })
  })

  it('still tells the market’s fall from the stock’s own the next morning, without quotes', () => {
    const bars = Array.from({ length: 300 }, (_, i): Candle => {
      const close = i === 299 ? 95 : 100 + (i % 2)
      const time = Date.parse(`${dateOf(i - 300 + DAYS)}T09:00:00+08:00`) / 1000
      return { time, open: close, high: close, low: close, close, volume: 100 }
    })
    const reference = {
      ...shares,
      bases: [{ ...shares.bases[0]!, date: dateOf(DAYS - 2) }],
      last: { date: dateOf(DAYS - 1), market: -0.05, peers: null },
    }
    // Before the open the source answers without prices, for the companions as well.
    const cleared = {
      price: null,
      prevClose: 95,
      high: null,
      low: null,
      volume: null,
      limitUp: null,
      limitDown: null,
    }
    expect(
      read(
        priceDay(
          dailyHistory(bars, [], TZ)!,
          { quote: cleared, day: null },
          { listed: true, relative: { reference, today: {} } },
        )!,
      ),
    ).toEqual({ date: dateOf(DAYS - 1), found: ['new-low'], follows: true })
  })

  it('reports an ordinary move on a day it should have fallen', () => {
    expect(judge(101, -0.05).found).toEqual(['falling-less'])
    expect(judge(103.02, -0.05).found).toEqual(['against-market-up'])
    expect(judge(101, 0.05).found).toEqual(['rising-less'])
  })

  it('does not call a fall the market’s when the market explains little of it', () => {
    expect(judge(98.98, -0.005)).toMatchObject({ found: ['new-low'], follows: false })
  })
})
