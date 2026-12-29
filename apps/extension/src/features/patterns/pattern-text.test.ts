import { describe, expect, it } from 'vitest'

import type { Stage } from '@tickside/core/compute/patterns/stage'

import { drawnOf, matchText, stageHint, stageText } from './pattern-text'

describe('matchText', () => {
  it('gives likeness for shapes, and touches for lines: their score only orders them', () => {
    expect(matchText({ from: 0, score: 0.874, lines: [] })).toBe('像 87')
    expect(matchText({ from: 0, score: 0.874, lines: [], touches: 4 })).toBe('碰過 4 次')
    expect(matchText({ from: 0, score: 0.874, lines: [], touches: 0 })).toBe('')
    expect(matchText(null)).toBe('')
  })
})

const stage = (over: Partial<Stage>): Stage => ({
  way: 'up',
  price: 52.3,
  line: [],
  gap: 0.0214,
  past: 0,
  ...over,
})

const along = (...of: Parameters<typeof stageText>) => stageText(...of).text
const listedAt = (own: Stage, price: number) =>
  stageText({ ...own, gap: 0.001 }, '50', 'd', { price, day: '今天' })

describe('how far along a stock is', () => {
  it('is what is still to go to the price that completes it', () => {
    expect(stageText(stage({}), '52.3', 'd')).toEqual({ text: '還差 2.1% 突破 52.3', loud: true })
    expect(along(stage({ way: 'down' }), '48', 'w')).toBe('還差 2.1% 跌破 48')
    // Right at it is not past it.
    expect(along(stage({ gap: -0 }), '52.3', 'd')).toBe('還差 0.0% 突破 52.3')
    expect(stageText(stage({ gap: 0.031 }), '52.3', 'd').loud).toBe(false)
  })

  it('is the bars it has closed past it for, in those of the chart', () => {
    const past = stage({ gap: -0.01, past: 3 })
    expect(stageText(past, '52.3', 'd')).toEqual({ text: '突破 52.3 第 3 天', loud: true })
    expect(along(past, '52.3', 'w')).toBe('突破 52.3 第 3 週')
    expect(along({ ...past, way: 'down' }, '48', '60m')).toBe('跌破 48 第 3 根')
  })

  it('goes by the later price it is listed beside', () => {
    const [up, down] = [stage({ price: 50 }), stage({ way: 'down', price: 50 })]
    expect(listedAt(up, 40)).toEqual({ text: '還差 25.0% 突破 50', loud: false })
    expect(listedAt(down, 80)).toEqual({ text: '還差 37.5% 跌破 50', loud: false })
    expect(listedAt(up, 50.1)).toEqual({ text: '今天突破 50', loud: true })
    expect(listedAt(down, 49.9)).toEqual({ text: '今天跌破 50', loud: true })
    const on = { price: 51, day: '12/29' }
    expect(along(up, '50', 'd', on)).toBe('12/29 突破 50')
    expect(along({ ...down, past: 2 }, '50', 'd', on)).toBe('跌破 50 12/29 站回')
    const since = { past: 2 }
    expect(listedAt({ ...up, ...since }, 49)).toEqual({ text: '突破 50 今天跌回', loud: false })
    expect(listedAt({ ...down, ...since }, 51)).toEqual({ text: '跌破 50 今天站回', loud: false })
    expect(listedAt({ ...up, ...since }, 51).text).toBe('突破 50 第 2 天')
    expect(listedAt({ ...down, ...since }, 49).text).toBe('跌破 50 第 2 天')
  })

  it('is said by the closes in full, with the day they are of', () => {
    expect(stageHint(stage({}), '52.3', 'd', '12/28 ')).toBe(
      '12/28 收盤離突破價 52.3 還差 2.1%，差 3% 以內算接近',
    )
    expect(stageHint(stage({ way: 'down', past: 2 }), '48', 'w', '12/28 ')).toBe(
      '12/28 收在跌破價 48 之下，連續第 2 週',
    )
    expect(stageHint(stage({ past: 1 }), '52.3', '60m', '最新一根 60 分 K ')).toBe(
      '最新一根 60 分 K 收在突破價 52.3 之上，連續第 1 根',
    )
  })
})

const edge = (from: number, to: number) => [
  { i: 2, price: from },
  { i: 9, price: to },
]

describe('drawnOf', () => {
  const [upper, lower] = [edge(20, 18), edge(10, 12)]
  const own = { way: 'down', price: 12.3, gap: 0.01, past: 0 } as const

  it('draws the edge that completes it once, on to the last bar', () => {
    const line = [lower[0]!, { i: 10, price: 12.3 }]
    expect(drawnOf({ lines: [upper, lower], stage: { ...own, line } })).toEqual({
      lines: [upper],
      level: line,
    })
  })

  it('leaves the outline of a drawn one whole, though the level begins on it', () => {
    const outline = [...edge(20, 10), { i: 10, price: 19 }]
    const line = [outline[0]!, { i: 10, price: 20 }]
    expect(drawnOf({ lines: [outline], stage: { ...own, line } })).toEqual({
      lines: [outline],
      level: line,
    })
    expect(drawnOf({ lines: [outline], stage: null })).toEqual({ lines: [outline], level: [] })
    expect(drawnOf(null)).toEqual({ lines: [], level: [] })
  })
})
