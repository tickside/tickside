import { describe, expect, it } from 'vitest'

import type { FuturesInstitutional } from '../domain/chips'
import type { BreadthDay } from './market-breadth'
import { breadthReading, futuresReading } from './readings'

const dateOf = (n: number) =>
  new Date(Date.UTC(2026, 0, 1) + n * 86_400_000).toISOString().slice(0, 10)

const position = (openNet: number) => ({
  tradedLong: 0,
  tradedShort: 0,
  tradedNet: 0,
  openLong: 0,
  openShort: 0,
  openNet,
  openNetValue: 0,
})
const futures = (nets: readonly number[]) =>
  nets.map((net, n): FuturesInstitutional => ({
    date: dateOf(n),
    contract: '臺股期貨',
    foreign: position(net),
    // The other groups must not leak into the reading.
    trust: position(-net * 2),
    dealer: position(1),
  }))
/** `n` days between −1,000 and −1,990, ten apart in a shuffled order. */
const shorts = (n: number) => Array.from({ length: n }, (_, i) => -1000 - ((i * 37) % 100) * 10)

describe('futuresReading', () => {
  it('ranks a short by its size: the most negative day of the year is the largest', () => {
    expect(futuresReading(futures([...shorts(240), -5000]))).toMatchObject({
      side: 'short',
      contracts: 5000,
      level: 'largest',
    })
    expect(futuresReading(futures([...shorts(240), -10]))).toMatchObject({
      side: 'short',
      level: 'smallest',
    })
  })

  it('ranks a long the other way round', () => {
    const longs = shorts(240).map((net) => -net)
    expect(futuresReading(futures([...longs, 5000]))).toMatchObject({
      side: 'long',
      level: 'largest',
    })
    expect(futuresReading(futures([...longs, 1005]))!.level).toBe('near-smallest')
    expect(futuresReading(futures([...longs, 1495]))!.level).toBe('middle')
  })

  it('says whether the position grew or shrank in five days, not whether the net rose', () => {
    const before = shorts(235)
    const change5 = (...last: number[]) => futuresReading(futures([...before, ...last]))!.change5
    expect(change5(-2000, -1, -1, -1, -1, -5000)).toEqual({ kind: 'grew', contracts: 3000 })
    expect(change5(-5000, -1, -1, -1, -1, -2000)).toEqual({ kind: 'shrank', contracts: 3000 })
    expect(change5(-2000, -1, -1, -1, -1, -2010)).toEqual({ kind: 'steady' })
    expect(change5(2000, -1, -1, -1, -1, -2000)).toEqual({ kind: 'turned' })
    expect(change5(0, -1, -1, -1, -1, -2000)).toEqual({ kind: 'turned' })
  })

  it('ranks a position among days on its own side, and not among a few', () => {
    const longs = shorts(150).map((net) => -net)
    const year = [...longs, ...Array.from({ length: 80 }, () => -10_000)]
    expect(futuresReading(futures([...year, -500]))!.level).toBe('smallest')
    expect(futuresReading(futures([...longs, ...longs, -10_000, -500]))!.level).toBeNull()
  })

  it('leaves out what a short history cannot tell', () => {
    expect(futuresReading(futures([5, 5, 5, 5, 5, 5]))!.change5).toEqual({ kind: 'steady' })
    expect(futuresReading(futures([-1000, -2000]))).toEqual({
      side: 'short',
      contracts: 2000,
      level: null,
      change5: null,
    })
    expect(futuresReading([])).toBeNull()
    expect(futuresReading(futures([...shorts(240), 0]))).toMatchObject({
      side: 'flat',
      level: null,
    })
  })
})

const breadth = (shares: readonly (number | null)[]) =>
  shares.map((share, n): BreadthDay => ({
    date: dateOf(n),
    moves: null,
    lines: [
      // Another average's line, to be left alone.
      { period: 5, above: 500, below: 500, level: 0, short: 0 },
      share === null
        ? null
        : { period: 20, above: share * 1000, below: 1000 - share * 1000, level: 9, short: 9 },
    ],
  }))
const ramp = (from: number, to: number) =>
  Array.from({ length: 21 }, (_, i) => from + ((to - from) * i) / 20)

describe('breadthReading', () => {
  it('compares the index and the share over twenty days', () => {
    // The day before the span must not be the one compared with.
    const reading = breadthReading(breadth([0.1, ...ramp(0.6, 0.4)]), [50, ...ramp(100, 103)])!
    expect(reading.index).toEqual({ change: expect.closeTo(0.03), direction: 'up' })
    expect(reading.share).toEqual({
      from: expect.closeTo(0.6),
      to: expect.closeTo(0.4),
      direction: 'down',
    })
  })

  it('calls small moves flat', () => {
    const reading = breadthReading(breadth(ramp(0.5, 0.45)), ramp(100, 99.5))!
    expect([reading.index.direction, reading.share.direction]).toEqual(['flat', 'flat'])
  })

  it('has no answer while either end is missing', () => {
    const closes = ramp(100, 103)
    expect(breadthReading(breadth(ramp(0.6, 0.4)).slice(1), closes.slice(1))).toBeNull()
    expect(breadthReading(breadth([null, ...ramp(0.6, 0.4).slice(1)]), closes)).toBeNull()
    expect(breadthReading(breadth(ramp(0.6, 0.4)), [...closes.slice(0, -1), null])).toBeNull()
  })
})
