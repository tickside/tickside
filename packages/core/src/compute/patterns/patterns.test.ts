import { describe, expect, it } from 'vitest'

import type { Bars } from './bars'
import type { Drawing } from './outline'
import {
  chartOf,
  drawingOf,
  findOutline,
  findPattern,
  PATTERN_BY_ID,
  PATTERNS,
  recognise,
  simplify,
} from './patterns'
import { outlineOf } from './outline'
import { trendShapes } from './trend-lines'

const dateOf = (n: number) =>
  new Date(Date.UTC(2026, 0, 1) + n * 86_400_000).toISOString().slice(0, 10)

/** Bars whose closes follow `drawing` (0–1) over `length` days, between 100 and 100 + `height`. */
function follow(drawing: Drawing, length: number, { height = 30, before = 0 } = {}): Bars {
  const at = (x: number) => {
    const k = Math.max(0, drawing.findIndex(([, ,], i) => i > 0 && drawing[i]![0] >= x) - 1)
    const [a, b] = [drawing[k]!, drawing[k + 1]!]
    return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])
  }
  const own = Array.from({ length }, (_, i) => 100 + height * at(i / (length - 1)))
  // Whatever came before is no part of it.
  const lead = Array.from({ length: before }, (_, i) => own[0]! + (i % 2 ? 1 : -1))
  return bars([...lead, ...own])
}
const bars = (close: number[], reach = 0.2): Bars => ({
  date: close.map((_, i) => dateOf(i)),
  open: Float64Array.from(close),
  high: Float64Array.from(close, (c) => c + reach),
  low: Float64Array.from(close, (c) => c - reach),
  close: Float64Array.from(close),
  volume: Float64Array.from(close, () => 1000),
})
const pattern = (id: string) => PATTERN_BY_ID.get(id)!
const find = (id: string, of: Bars) => findPattern(chartOf(of), pattern(id))
const drawnOnes = PATTERNS.filter(({ drawn }) => drawn)

describe('drawn patterns', () => {
  it.each(drawnOnes.map(({ id, icon }) => [id, icon[0]!] as const))(
    'finds %s where the closes follow it, over the days it took',
    (id, drawing) => {
      const match = find(id, follow(drawing, 60, { before: 70 }))
      expect(match?.score).toBeGreaterThan(0.95)
      expect(match?.from).toBe(70)
    },
  )

  it('finds the drawing itself best, whichever of them the closes follow', () => {
    const wrong = drawnOnes.filter(({ id, icon }) => {
      const chart = chartOf(follow(icon[0]!, 60))
      const best = drawnOnes
        .map((one) => ({ id: one.id, score: findPattern(chart, one)?.score ?? 0 }))
        .toSorted((a, b) => b.score - a.score)[0]!
      return best.id !== id
    })
    expect(wrong.map(({ id }) => id)).toEqual([])
  })

  it('tells a cup with a handle from a V, and a V from a bowl', () => {
    const vee = follow(pattern('v-bottom').icon[0]!, 60)
    expect(find('cup-handle', vee)).toBeNull()
    expect(find('round-bottom', vee)).toBeNull()
    expect(find('v-bottom', follow(pattern('round-bottom').icon[0]!, 60))).toBeNull()
  })

  it('draws the line on the turns the price made, at their prices', () => {
    const of = follow(pattern('double-bottom').icon[0]!, 60)
    const [line] = find('double-bottom', of)!.lines
    expect(line!.map(({ i, price }) => of.close[i] === price)).toEqual(line!.map(() => true))
    expect(line).toHaveLength(5)
    const [, first, middle, second] = line!
    expect(first!.price).toBeCloseTo(100, 0)
    expect(second!.price).toBeCloseTo(101.5, 0)
    expect(middle!.price).toBeCloseTo(116, 0)
  })

  it('finds nothing in a stock that hardly moved, nor in too few bars', () => {
    const vee = pattern('v-bottom').icon[0]!
    expect(find('v-bottom', follow(vee, 60, { height: 5 }))).toBeNull()
    expect(find('v-bottom', follow(vee, 19))).toBeNull()
  })

  it('asks for more likeness the stricter it is', () => {
    // A W whose second low is far above the first.
    const off = follow(
      [
        [0, 1],
        [0.25, 0],
        [0.5, 0.6],
        [0.75, 0.42],
        [1, 0.9],
      ],
      60,
    )
    const found = (['loose', 'normal', 'strict'] as const).map(
      (strictness) => findPattern(chartOf(off), pattern('double-bottom'), { strictness }) !== null,
    )
    expect(found[0]).toBe(true)
    expect(found[2]).toBe(false)
  })
})

/** Between two lines, turning at each in turn `times` times; the last turn is at the last bar. */
function between(
  upper: readonly [number, number],
  lower: readonly [number, number],
  { length = 61, times = 7 } = {},
): Bars {
  const leg = (length - 1) / (times - 1)
  return bars(
    Array.from({ length }, (_, i) => {
      const x = i / (length - 1)
      const [top, bottom] = [
        upper[0] + (upper[1] - upper[0]) * x,
        lower[0] + (lower[1] - lower[0]) * x,
      ]
      const phase = (i / leg) % 2
      return bottom + (top - bottom) * (phase <= 1 ? phase : 2 - phase)
    }),
  )
}

const rise = (days: number) => Array.from({ length: days }, (_, i) => 100 + (30 * (i + 1)) / days)

describe('trend lines', () => {
  it.each([
    ['box', [120, 120], [100, 100]],
    ['channel-up', [120, 140], [100, 120]],
    ['channel-down', [140, 120], [120, 100]],
    ['triangle-symmetric', [130, 118], [100, 112]],
    ['triangle-ascending', [130, 130], [100, 124]],
    ['triangle-descending', [130, 106], [100, 100]],
    ['wedge-falling', [140, 108], [118, 98]],
    ['broadening', [115, 130], [110, 95]],
  ] as const)('takes a price between those lines for %s and no other', (id, upper, lower) => {
    const chart = chartOf(between(upper, lower))
    const shapes = PATTERNS.filter(({ group }) => group === 'range' || /^(channel|wedge)/.test(id))
      .filter(({ drawn, id: own }) => !drawn && !/flag|pennant/.test(own))
      .filter((one) => ['range', 'continuation'].includes(one.group) && findPattern(chart, one))
    expect(shapes.map((one) => one.id)).toEqual([id])
  })

  it('takes a falling wedge upside down for a rising one', () => {
    const falling = between([140, 108], [118, 98])
    const rising = chartOf(bars([...falling.close].map((close) => 240 - close)))
    expect(findPattern(rising, pattern('wedge-rising'))).not.toBeNull()
    expect(findPattern(rising, pattern('wedge-falling'))).toBeNull()
  })

  it('puts the lines where the price turned', () => {
    const [upper, lower] = find('box', between([120, 120], [100, 100]))!.lines
    for (const { price } of upper!) expect(price).toBeCloseTo(120.2, 0)
    for (const { price } of lower!) expect(price).toBeCloseTo(99.8, 0)
  })

  it('takes no lines for a channel that are far from side by side, nor one that ends below zero', () => {
    const [channel, wide] = [between([140, 112], [120, 92]), between([140, 125], [120, 85])]
    expect(find('channel-down', channel)).not.toBeNull()
    expect(find('channel-down', wide)).toBeNull()
    const low = bars(
      [...channel.close].map((close) => close - 95),
      0.01,
    )
    expect(find('channel-down', low)).toBeNull()
  })

  it('takes only what gives on both sides for broadening', () => {
    expect(find('broadening', between([140, 125], [130, 85]))).toBeNull()
  })

  it('does not take where one began to look for a turn', () => {
    const box = between([120, 120], [100, 100])
    const after = bars([126, ...box.close])
    const [upper] = trendShapes(after, 'normal', [62]).get('box')!.lines
    expect(upper!.at(-1)!.price).toBeCloseTo(120.2, 5)
  })

  it('sees no box once the price has left it', () => {
    const inside = between([120, 120], [100, 100])
    const left = bars([...inside.close, 124, 128, 132, 136, 140, 144])
    expect(find('box', left)).toBeNull()
  })

  it('finds a flag after a steep rise, and none after a slow one', () => {
    const rest = [129, 128, 129.5, 127.5, 128.5, 127, 128, 126.5]
    expect(find('flag-up', bars([...Array(20).fill(100), ...rise(6), ...rest]))).not.toBeNull()
    expect(find('flag-up', bars([...rise(90), ...rest]))).toBeNull()
    expect(find('flag-down', bars([...Array(20).fill(100), ...rise(6), ...rest]))).toBeNull()
  })

  it('takes three turns at one price for a resistance, until a close goes through', () => {
    const tested = between([120, 120], [100, 108], { length: 71, times: 8 })
    const match = find('resistance', tested)
    expect(match?.touches).toBe(3)
    expect(match?.lines[0]!.at(-1)!.price).toBeCloseTo(120.2, 0)
    expect(find('resistance', bars([...tested.close, 126]))).toBeNull()
  })

  it('draws a rising line under higher and higher lows', () => {
    const rising = between([120, 150], [100, 130], { length: 81, times: 9 })
    const match = find('trend-up', rising)
    const [line] = match!.lines
    expect(line!.at(-1)!.price).toBeGreaterThan(line![0]!.price)
    expect(find('trend-down', rising)).toBeNull()
  })
})

describe('one’s own drawing', () => {
  it('is known for the pattern it was meant as, or for none', () => {
    const shaky: Drawing = [
      [0, 0.95],
      [0.22, 0.06],
      [0.53, 0.5],
      [0.78, 0],
      [1, 0.7],
    ]
    expect(recognise(shaky)?.pattern.id).toBe('double-bottom')
    const zigzag = Array.from({ length: 12 }, (_, i) => [i / 11, i % 2] as const)
    expect(recognise(zigzag)).toBeNull()
  })

  it('is none without width or height', () => {
    expect(outlineOf([[0.5, 0]])).toBeNull()
    expect(
      outlineOf([
        [0, 0.5],
        [1, 0.5],
      ]),
    ).toBeNull()
    expect(
      outlineOf([
        [0.5, 0],
        [0.5, 1],
      ]),
    ).toBeNull()
  })

  it('may be drawn at any height and width, and from right to left', () => {
    const vee: Drawing = [
      [0.9, 0.4],
      [0.6, 0.2],
      [0.3, 0.4],
    ]
    const like = findOutline(chartOf(follow(pattern('v-bottom').icon[0]!, 60)), outlineOf(vee)!)
    expect(like?.score).toBeGreaterThan(0.95)
  })

  it('finds what comes nearest when asked for less likeness', () => {
    const outline = outlineOf(pattern('double-top').icon[0]!)!
    const chart = chartOf(follow(pattern('head-shoulders-top').icon[0]!, 60))
    const strict = findOutline(chart, outline, { strictness: 'strict' })
    const nearest = findOutline(chart, outline, { strictness: 'strict', least: 0 })
    expect(strict).toBeNull()
    expect(nearest!.score).toBeGreaterThan(0.4)
    // Up and down all the way, against one that only rose.
    const zigzag = outlineOf(Array.from({ length: 10 }, (_, i) => [i / 9, i % 2]))!
    const rising = chartOf(bars(rise(60)))
    expect(findOutline(rising, zigzag)).toBeNull()
    expect(findOutline(rising, zigzag, { least: 0 })).not.toBeNull()
  })

  it('taken from a stock finds that stock, with only the points it bends at', () => {
    const chart = chartOf(follow(pattern('double-bottom').icon[0]!, 60))
    const own = drawingOf(chart, 60)!
    expect(own).toHaveLength(5)
    expect(findOutline(chart, outlineOf(own)!)!.score).toBeGreaterThan(0.95)
  })

  it('keeps both ends and every real turn when simplified', () => {
    const line = Array.from({ length: 41 }, (_, i) => [i / 40, Math.abs(i - 20) / 20] as const)
    expect(simplify(line)).toEqual([
      [0, 1],
      [0.5, 0],
      [1, 1],
    ])
  })
})
