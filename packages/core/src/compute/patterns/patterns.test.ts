import { describe, expect, it } from 'vitest'

import type { Bars } from './bars'
import type { Drawing } from './outline'
import {
  chartOf,
  DAY_LENGTHS,
  drawingOf,
  findOutline,
  findPattern,
  PATTERN_BY_ID,
  PATTERNS,
  WEEK_LENGTHS,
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
/** Over the lengths 選股 asks for. */
const find = (id: string, of: Bars) =>
  findPattern(chartOf(of), pattern(id), { lengths: DAY_LENGTHS })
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
    expect(find('v-bottom', follow(vee, 60, { height: 7 }))).toBeNull()
    expect(find('v-bottom', follow(vee, 60, { height: 9 }))).not.toBeNull()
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

/** Straight from each point to the next: bar and price. */
const turning = (turns: readonly (readonly [i: number, price: number])[]) =>
  bars(
    Array.from({ length: turns.at(-1)![0] + 1 }, (_, i) => {
      const k = Math.max(
        1,
        turns.findIndex(([own]) => own >= i),
      )
      const [a, b] = [turns[k - 1]!, turns[k]!]
      return a[1] + ((b[1] - a[1]) * (i - a[0])) / (b[0] - a[0])
    }),
  )

const rise = (days: number) => Array.from({ length: days }, (_, i) => 100 + (30 * (i + 1)) / days)

const after = (...rest: number[]) => bars([...Array(20).fill(100), ...rise(6), ...rest])

const upsideDown = (of: Bars) => bars([...of.close].map((close) => 240 - close))

const through = (peak: number) =>
  turning([
    [0, 100],
    [10, 120],
    [20, 104],
    [30, 120],
    [40, 104],
    [50, peak],
    [60, 104],
    [70, 120],
    [80, 104],
    [90, 118],
  ])

/** The rest as bars around 128, each reaching as far as given either way. */
const reaching = (...reach: number[]): Bars => {
  const rest = after(...reach.map(() => 128))
  const from = rest.close.length - reach.length
  const by = (sign: 1 | -1) => rest.close.map((c, i) => c + sign * (reach[i - from] ?? 0.2))
  return { ...rest, high: by(1), low: by(-1) }
}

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
    // Lows of 12 to 3 in fifty days: the line through them is below nothing by now.
    const falling = bars([...between([40, 21.5], [20, 1.5]).close, 20, 19, 18, 17, 16, 15], 0.01)
    expect(find('channel-down', falling)).toBeNull()
  })

  it('takes only what gives on both sides for broadening', () => {
    expect(find('broadening', between([140, 125], [130, 85]))).toBeNull()
  })

  it('does not take where one began to look for a turn', () => {
    const box = between([120, 120], [100, 100])
    const later = bars([126, ...box.close])
    const [upper] = trendShapes(later, 'normal', [62]).get('box')!.lines
    expect(upper!.at(-1)!.price).toBeCloseTo(120.2, 5)
  })

  it('sees no box once the price has left it', () => {
    const inside = between([120, 120], [100, 100])
    const left = bars([...inside.close, 124, 128, 132, 136, 140, 144])
    expect(find('box', left)).toBeNull()
  })

  it('sees none of them from the first close beyond a line', () => {
    const inside = between([120, 120], [100, 100])
    expect(find('box', bars([...inside.close, 104]))).not.toBeNull()
    expect(find('box', bars([...inside.close, 97]))).toBeNull()
    const wedge = between([140, 108], [118, 98])
    expect(find('wedge-falling', bars([...wedge.close, 104]))).not.toBeNull()
    expect(find('wedge-falling', bars([...wedge.close, 113]))).toBeNull()
  })

  it('draws no line where the price has not turned', () => {
    // Swings along the top all the way, but lows that are only turned at in one half.
    const late = turning([
      [0, 100],
      [30, 130],
      [36, 112],
      [42, 124],
      [48, 106],
      [54, 118],
      [60, 101],
    ])
    const early = turning([
      [0, 130],
      [6, 101],
      [12, 118],
      [18, 106],
      [24, 124],
      [30, 112],
      [60, 130],
    ])
    // Highs all along, but no low before the second half.
    const above = turning([
      [0, 120],
      [10, 130],
      [35, 104],
      [42, 118],
      [48, 100],
      [54, 112],
      [60, 101],
    ])
    for (const one of [late, early, above]) {
      expect([...trendShapes(one, 'normal', [60, 61])]).toEqual([])
    }
  })

  it('starts the lines where the price has turned at both', () => {
    // The low comes 10 days after the high: nothing is known of the lower line before it.
    const { from, lines } = find('channel-down', between([140, 112], [120, 92]))!
    const starts = lines.map((line) => line[0]!.i)
    expect(starts).toEqual([from, from])
    expect(from).toBeGreaterThanOrEqual(20)
  })

  it('takes no lines through turns that are nowhere near them, or too few', () => {
    const box = between([120, 120], [100, 100])
    // One day it traded far above, and closed as before.
    const high = box.high.map((price, i) => (i === 30 ? price + 9 : price))
    expect(trendShapes(box, 'normal', [61]).has('box')).toBe(true)
    expect(trendShapes({ ...box, high }, 'normal', [61]).has('box')).toBe(false)
    // Two highs and two lows are on any two lines.
    const few = turning([
      [0, 110],
      [8, 120],
      [20, 100],
      [38, 120],
      [50, 100],
      [60, 112],
    ])
    expect([...trendShapes(few, 'normal', [61])]).toEqual([])
  })

  it('finds one of a month too', () => {
    expect(find('box', between([120, 120], [100, 100], { length: 31 }))).not.toBeNull()
  })

  it('finds a flag after a steep rise, and none after a slow one', () => {
    const rest = [129, 128, 129.5, 127.5, 128.5, 127, 128, 126.5]
    expect(find('flag-up', bars([...Array(20).fill(100), ...rise(6), ...rest]))).not.toBeNull()
    expect(find('flag-up', bars([...rise(90), ...rest]))).toBeNull()
    expect(find('flag-down', bars([...Array(20).fill(100), ...rise(6), ...rest]))).toBeNull()
  })

  describe('a rest after a steep rise', () => {
    const REST = [129, 128, 129.5, 127.5, 128.5, 127, 128, 126.5]

    it('is a flag upside down after a fall', () => {
      expect(find('flag-down', upsideDown(after(...REST)))).not.toBeNull()
      expect(find('flag-up', upsideDown(after(...REST)))).toBeNull()
    })
    it('is over with the first close beyond it, either way', () => {
      expect(find('flag-up', after(...REST, 127))).not.toBeNull()
      expect(find('flag-up', after(...REST, 133))).toBeNull()
      expect(find('flag-up', after(...REST, 121))).toBeNull()
    })
    it('is none when it gives back half of the rise, or goes on rising', () => {
      expect(find('flag-up', after(130, 117, 129, 116, 129, 117, 129, 118))).toBeNull()
      expect(find('flag-up', after(130, 131, 132, 133, 134, 135, 136, 137))).toBeNull()
    })
    it('is none when the price had been far higher before it', () => {
      const higher = [...rise(6), 140, 160, 148, 136]
      expect(find('flag-up', bars([...Array(20).fill(100), ...higher, ...REST]))).toBeNull()
      const spike = [105, 110, 150, 120, 125, 130]
      expect(find('flag-up', bars([...Array(20).fill(100), ...spike, ...REST]))).toBeNull()
    })
    it('is a pennant when it narrows', () => {
      const narrowing = reaching(4, 3.5, 3, 2.5, 2, 1.5, 1, 0.5)
      expect(find('pennant-up', narrowing)).not.toBeNull()
      const { high, low } = narrowing
      const fallen: Bars = {
        ...upsideDown(narrowing),
        high: low.map((price) => 240 - price),
        low: high.map((price) => 240 - price),
      }
      expect(find('pennant-down', fallen)).not.toBeNull()
      expect(find('pennant-up', after(...REST))).toBeNull()
    })
    it('does not narrow for a last bar that has only begun', () => {
      const week = reaching(3, 3, 3, 3, 3, 3, 3, 0.2)
      expect(find('flag-up', week)).not.toBeNull()
      expect(find('pennant-up', week)).toBeNull()
    })
    it('narrows by the bars before the last, however far that one reaches', () => {
      const wide = reaching(4, 3.6, 3.2, 2.8, 2.4, 2, 1.6, 7.5)
      expect(find('pennant-up', wide)).not.toBeNull()
    })
    it('is none yet after five bars', () => {
      expect(find('pennant-up', reaching(3, 2.4, 1.8, 1.2, 0.6))).toBeNull()
      expect(find('pennant-up', reaching(3, 2.6, 2.2, 1.8, 1.4, 1, 0.6))).not.toBeNull()
    })
    it('takes a longer pole where bars move further', () => {
      const flag = chartOf(after(...REST))
      const by = (steep: number) => findPattern(flag, pattern('flag-up'), { steep })
      expect(by(0.27)).not.toBeNull()
      expect(by(0.35)).toBeNull()
    })
  })

  it('takes neither two turns for a line, nor one the price is far from', () => {
    const twice = between([120, 120], [100, 108], { length: 51, times: 6 })
    expect(find('resistance', twice)).toBeNull()
    const tested = between([120, 120], [100, 108], { length: 71, times: 8 })
    expect(find('resistance', bars([...tested.close, 104, 101]))).toBeNull()
  })

  it('takes no line the price has closed beyond since', () => {
    expect(find('resistance', through(120))).not.toBeNull()
    expect(find('resistance', through(130))).toBeNull()
  })

  it('looks no further back than the longest length asked for', () => {
    const tested = chartOf(between([120, 120], [100, 108], { length: 71, times: 8 }))
    const asked = (lengths: readonly number[]) =>
      findPattern(tested, pattern('resistance'), { lengths })
    expect(asked(DAY_LENGTHS)).not.toBeNull()
    expect(asked(WEEK_LENGTHS)).toBeNull()
  })

  it('finds a support and a falling line where their mirror images are', () => {
    const tested = between([120, 120], [100, 108], { length: 71, times: 8 })
    const support = bars([...tested.close].map((close) => 220 - close))
    expect(find('support', support)?.touches).toBe(3)
    expect(find('resistance', support)).toBeNull()
    const rising = between([120, 150], [100, 130], { length: 81, times: 9 })
    const falling = bars([...rising.close].map((close) => 250 - close))
    const [line] = find('trend-down', falling)!.lines
    expect(line!.at(-1)!.price).toBeLessThan(line![0]!.price)
    expect(find('support', falling)).toBeNull()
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
