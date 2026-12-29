import { describe, expect, it } from 'vitest'

import type { Bars } from './bars'
import { bars, between, follow } from './fixtures'
import type { Drawing } from './outline'
import { chartOf, PATTERN_BY_ID, PATTERNS } from './patterns'
import { findStaged, hasStages, kindOf } from './stage'

const find = (id: string, of: Bars) => findStaged(chartOf(of), PATTERN_BY_ID.get(id)!)
const and = (of: Bars, ...more: number[]) => bars([...of.close, ...more])
const flipped = (of: Bars) => bars([...of.close].map((close) => 240 - close))

/** Turns at bars 15, 30 and 45, in between at 116.5; ends on bar 60. */
const doubled = (end: number): Drawing => [
  [0, 1],
  [0.25, 0],
  [0.5, 0.55],
  [0.75, 0.05],
  [1, end],
]

describe('the price a drawn pattern is completed at', () => {
  it('is the turn between two bottoms, and tells since when the close is past it', () => {
    const { stage } = find('double-bottom', follow(doubled(0.75), 61))!
    expect(stage).toMatchObject({ way: 'up' })
    expect(stage!.price).toBeCloseTo(116.5, 9)
    // From 101.5 on bar 45 by 1.4 a bar: over it from bar 56 on.
    expect(stage!.past).toBe(5)
    expect(stage!.gap).toBeCloseTo((116.5 - 122.5) / 122.5, 9)
    expect(stage!.line.map(({ i }) => i)).toEqual([30, 60])
    expect(kindOf(stage!)).toBe('past-up')
  })

  it('is the furthest of several turns, not the last', () => {
    const tripled: Drawing = [
      [0, 1],
      [0.175, 0.02],
      [0.35, 0.6],
      [0.5, 0],
      [0.65, 0.5],
      [0.825, 0.04],
      [1, 0.8],
    ]
    const { stage } = find('triple-bottom', follow(tripled, 121))!
    expect(stage!.price).toBeCloseTo(118, 9)
  })

  it('is still to go while the close is under it', () => {
    const near = find('double-bottom', follow(doubled(0.5), 61))!.stage!
    expect(near.past).toBe(0)
    expect(near.gap).toBeCloseTo(1.5 / 115, 9)
    expect(kindOf(near)).toBe('near-up')
    const early = find('double-bottom', follow(doubled(0.4), 61))!.stage!
    expect(early.gap).toBeCloseTo(4.5 / 112, 9)
    expect(kindOf(early)).toBe('forming')
  })

  it('is the highest close between them, also where the line is not drawn through it', () => {
    const w = follow(doubled(0.75), 61)
    // Beside the second bottom, far from the turn; and one before the first, which is none of it.
    const higher = bars([...w.close].map((close, i) => (i === 42 || i === 3 ? 121 : close)))
    const { stage } = find('double-bottom', higher)!
    expect(stage).toMatchObject({ price: 121, past: 2 })
    expect(stage!.line[0]!.i).toBe(42)
  })

  it('is the rim of a bowl, not the middle of its way down', () => {
    const bowl = PATTERN_BY_ID.get('round-bottom')!.icon[0]!
    const { stage } = find('round-bottom', follow([...bowl.slice(0, -1), [1, 0.8]], 60))!
    expect(stage!.price).toBeCloseTo(130, 9)
    expect(stage).toMatchObject({ way: 'up', past: 0 })
    expect(stage!.gap).toBeCloseTo(6 / 124, 9)
  })

  it('is near up to three percent, that included', () => {
    const stage = { way: 'down', price: 1, line: [], past: 0 } as const
    expect([kindOf({ ...stage, gap: 0.03 }), kindOf({ ...stage, gap: 0.0301 })]).toEqual([
      'near-down',
      'forming',
    ])
  })

  it('is below for a top', () => {
    const { stage } = find('double-top', flipped(follow(doubled(0.75), 61)))!
    expect(stage).toMatchObject({ way: 'down', past: 5 })
    expect(stage!.price).toBeCloseTo(123.5, 9)
    expect(stage!.gap).toBeLessThan(0)
  })

  it('follows a neckline that leans', () => {
    const drawing: Drawing = [
      [0, 1],
      [0.2, 0.35],
      [0.35, 0.6],
      [0.5, 0],
      [0.65, 0.75],
      [0.8, 0.35],
      [1, 0.85],
    ]
    const { stage } = find('head-shoulders-bottom', follow(drawing, 121))!
    // Through 118 on bar 42 and 122.5 on bar 78, on to bar 120.
    expect(stage!.price).toBeCloseTo(127.75, 9)
    expect(stage!.past).toBe(0)
  })

  it('is nowhere for one that is completed at no price', () => {
    const vee = follow(PATTERN_BY_ID.get('v-bottom')!.icon[0]!, 61)
    expect(find('v-bottom', vee)!.stage).toBeNull()
    const without = PATTERNS.filter((one) => !hasStages(one)).map(({ id }) => id)
    expect(without).toEqual([
      'v-bottom',
      'v-top',
      'retest-up',
      'retest-down',
      'stairs-up',
      'stairs-down',
    ])
  })
})

describe('lines the price leaves', () => {
  const triangle = between([130, 118], [100, 112])

  it('goes by the nearer of the two where it may leave by either', () => {
    // Ends at the lower one.
    expect(find('triangle-symmetric', triangle)!.stage).toMatchObject({ way: 'down', past: 0 })
    const { stage } = find(
      'triangle-symmetric',
      between([130, 118], [100, 112], { length: 71, times: 8 }),
    )!
    expect(stage).toMatchObject({ way: 'up', past: 0 })
    expect(stage!.price).toBeCloseTo(118.2, 1)
  })

  it('still knows one it has just left, with the lines as they were, drawn on', () => {
    const { stage, lines } = find('triangle-symmetric', and(triangle, 125, 126))!
    expect(stage).toMatchObject({ way: 'up', past: 2 })
    // Falls by 0.2 a bar, two more of them.
    expect(stage!.price).toBeCloseTo(117.8, 1)
    expect(lines.map((line) => line.at(-1)!.i)).toEqual([62, 62])
    expect(find('triangle-symmetric', and(triangle, 100))!.stage).toMatchObject({
      way: 'down',
      past: 1,
    })
  })

  it('counts from the first close past the line, also while that was hardly past it', () => {
    const box = between([120, 120], [100, 100], { length: 71, times: 8 })
    expect(find('box', and(box, 120.8, 120.9))).not.toBeNull()
    expect(find('box', and(box, 120.8, 120.9, 125))!.stage).toMatchObject({ way: 'up', past: 3 })
  })

  it('forgets one left long ago, and one left the way it does not lean', () => {
    const after = (n: number) => and(triangle, ...Array.from({ length: n }, () => 126))
    expect(find('triangle-symmetric', after(5))).not.toBeNull()
    expect(find('triangle-symmetric', after(6))).toBeNull()
    const rising = between([130, 130], [100, 124])
    expect(find('triangle-ascending', and(rising, 134))!.stage).toMatchObject({
      way: 'up',
      past: 1,
    })
    expect(find('triangle-ascending', and(rising, 112))).toBeNull()
  })

  it('says no way out of lines that have crossed since', () => {
    // They meet four bars after the last: on the fifth, 112.3 is above the one and below the other.
    const narrow = between([130, 113.6], [100, 111.6], { length: 49 })
    expect(find('triangle-symmetric', narrow)).not.toBeNull()
    const met = find('triangle-symmetric', and(narrow, 116, 116, 116, 116, 112.3))
    expect(met).toBeNull()
  })

  it.each([
    ['resistance', 'up'],
    ['support', 'down'],
    ['trend-down', 'up'],
    ['trend-up', 'down'],
  ] as const)('leaves %s the way it holds the price back', (id, way) => {
    const level = between([120, 120], [100, 100], { length: 71, times: 8 })
    const falling = between([150, 122], [120, 92], { length: 71, times: 8 })
    const of = id.startsWith('trend') ? falling : level
    const own = way === 'up' ? of : flipped(of)
    const beyond = own.close.at(-1)! + (way === 'up' ? 6 : -6)
    expect(find(id, own)!.stage).toMatchObject({ way, past: 0 })
    expect(find(id, and(own, beyond))!.stage).toMatchObject({ way, past: 1 })
  })

  it('draws on the rest of a flag just left, not the rise before it', () => {
    const rise = Array.from({ length: 6 }, (_, i) => 105 + 5 * i)
    const flag = bars([...Array(20).fill(100), ...rise, 129, 128, 129, 128, 129, 128, 129, 128])
    const { lines: before } = find('flag-up', flag)!
    const { lines, stage } = find('flag-up', and(flag, 140))!
    expect(stage).toMatchObject({ way: 'up', past: 1 })
    expect(lines[0]).toEqual(before[0])
    expect(lines.slice(1).map((line) => line.at(-1)!.i)).toEqual([34, 34])
  })

  it('is gone once the price is back between them', () => {
    const back = find('triangle-symmetric', and(triangle, 125, 115))
    expect(back?.stage?.past ?? 0).toBe(0)
  })
})
