import { describe, expect, it } from 'vitest'

import { CANDLES, candleAt, type CandleId } from './candlesticks'

type Row = readonly [open: number, high: number, low: number, close: number]
const column = (rows: readonly Row[], k: number) => rows.map((row) => row[k]!)
const series = (rows: readonly Row[]) => ({
  open: column(rows, 0),
  high: column(rows, 1),
  low: column(rows, 2),
  close: column(rows, 3),
})
/** Every pattern that ends at the last bar, but the plain long and shadowed ones. */
const found = (rows: readonly Row[]) =>
  CANDLES.filter((one) => candleAt(series(rows), rows.length - 1, one)).map(({ id }) => id)
/** Upside down around 100. */
const flipped = (rows: readonly Row[]) =>
  rows.map(([o, h, l, c]): Row => [200 - o, 200 - l, 200 - h, 200 - c])
const quiet: Row = [100, 100.8, 99.6, 100.4]

const CASES: readonly [up: CandleId, down: CandleId, rows: readonly Row[]][] = [
  ['long-up', 'long-down', [quiet, [98, 102.2, 97.9, 102]]],
  [
    'engulfing-up',
    'engulfing-down',
    [
      [110, 110.5, 107, 108],
      [108, 108.2, 105, 106],
      [106, 106.2, 103, 104],
      [104, 104.2, 101, 102],
      [102, 102.2, 99, 100],
      [100, 100.5, 97.5, 98],
      [97.5, 101, 97, 100.6],
    ],
  ],
  [
    'island-bottom',
    'island-top',
    [
      [104, 104.5, 101, 101.5],
      [99, 99.5, 98, 98.6],
      [100.5, 103, 100.2, 102.8],
    ],
  ],
  [
    'three-swallowed-up',
    'three-swallowed-down',
    [
      [104, 104.5, 102, 102.5],
      [102.5, 103, 101, 101.5],
      [101.5, 102, 99, 99.5],
      [99, 105, 98.5, 104.5],
    ],
  ],
  [
    'inside-up',
    'inside-down',
    [
      [104, 104.2, 99.5, 100],
      [101, 102.5, 100.5, 102],
      [102, 105, 101.5, 104.8],
    ],
  ],
  [
    'morning-star',
    'evening-star',
    [
      [104, 104.2, 99.5, 100],
      [99.5, 100, 98.5, 99.8],
      [100, 103.5, 99.8, 103],
    ],
  ],
  [
    'three-up',
    'three-down',
    [
      [98, 100.2, 97.8, 100],
      [99.5, 102.2, 99.3, 102],
      [101.5, 104.2, 101.3, 104],
    ],
  ],
  ['lower-shadow', 'upper-shadow', [quiet, [100, 100.6, 96.5, 100.5]]],
]

describe('candlesticks', () => {
  it.each(CASES)('tells %s, and its mirror image %s', (up, down, rows) => {
    expect(found(rows)).toContain(up)
    expect(found(rows)).not.toContain(down)
    expect(found(flipped(rows))).toContain(down)
    expect(found(flipped(rows))).not.toContain(up)
  })

  it('has a case for every pattern', () => {
    const covered = [...CASES.flatMap(([up, down]) => [up, down]), 'doji']
    expect(CANDLES.map(({ id }) => id).toSorted()).toEqual(covered.toSorted())
  })

  it('takes a day that ends where it began for a doji, unless it did not move at all', () => {
    expect(found([[100, 101.5, 98.5, 100.1]])).toContain('doji')
    expect(found([[100, 100, 100, 100]])).toEqual([])
  })

  it('does not take a small red after a fall for an engulfing one', () => {
    const [, , rows] = CASES[1]!
    const short: Row = [98.2, 99.6, 98, 99.4]
    expect(found([...rows.slice(0, -1), short])).not.toContain('engulfing-up')
  })

  it.each<[string, CandleId, hit: readonly Row[], miss: readonly Row[]]>([
    ['a body of 3%', 'long-up', [[100, 103.2, 99.9, 103]], [[100, 103.1, 99.9, 102.9]]],
    ['a body of 60% of the bar', 'long-up', [[100, 105, 98.4, 104]], [[100, 105.4, 98.4, 104]]],
    [
      'a fall before engulfing',
      'engulfing-up',
      CASES[1]![2],
      [[97, 97.5, 95, 96], ...CASES[1]![2].slice(1)],
    ],
    [
      'half of the long black regained by a morning star',
      'morning-star',
      [...CASES[5]![2].slice(0, 2), [100, 102.2, 99.8, 102]],
      [...CASES[5]![2].slice(0, 2), [100, 102.2, 99.8, 101.9]],
    ],
    [
      'a second day inside the first',
      'inside-up',
      CASES[4]![2],
      [CASES[4]![2][0]!, [101, 104.6, 100.5, 104.5], [104.5, 106, 104, 105.5]],
    ],
    [
      'a third day beyond the first',
      'inside-up',
      CASES[4]![2],
      [...CASES[4]![2].slice(0, 2), [102, 104, 101.5, 103.9]],
    ],
    [
      'next to nothing on the other side of a shadow',
      'lower-shadow',
      [[100, 101.4, 96.5, 100.5]],
      [[100, 101.7, 96.5, 100.5]],
    ],
    [
      'a small star',
      'morning-star',
      CASES[5]![2],
      [CASES[5]![2][0]!, [99, 101, 98.5, 100.5], CASES[5]![2][2]!],
    ],
  ])('asks for %s', (_, id, hit, miss) => {
    expect(found(hit)).toContain(id)
    expect(found(miss)).not.toContain(id)
  })

  it('cannot tell without the bars it reads, or without opening prices', () => {
    const engulfing = CANDLES.find(({ id }) => id === 'engulfing-up')!
    const [, , rows] = CASES[1]!
    expect(candleAt(series(rows.slice(1)), 5, engulfing)).toBeNull()
    expect(candleAt({ ...series(rows), open: rows.map(() => null) }, 6, engulfing)).toBeNull()
  })
})
