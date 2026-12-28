import { describe, expect, it } from 'vitest'

import type { BreadthDay } from '@/queries/market-breadth'

import {
  aboveShare,
  breadthChart,
  breadthRows,
  fillFooter,
  formatShare,
  monthTicks,
  netMoves,
} from './ma-breadth-view'

const line = (period: number, above: number, below: number, level = 0, short = 0) => ({
  period,
  above,
  below,
  level,
  short,
})
const day = (date: string, ...lines: BreadthDay['lines']): BreadthDay => ({
  date,
  moves: { up: 600, down: 350, unchanged: 40 },
  lines,
})

describe('aboveShare', () => {
  it('divides by above plus below of that line, not by a common total', () => {
    expect(aboveShare(line(5, 381, 1590, 20))).toBeCloseTo(381 / 1971, 10)
  })

  it('has no reading when neither side has a stock, rather than 0%', () => {
    expect(aboveShare(line(5, 0, 0, 3))).toBeNull()
    expect(aboveShare(line(5, 0, 12))).toBe(0)
    expect(aboveShare(null)).toBeNull()
  })
})

describe('formatShare', () => {
  it('rounds to whole percents, without calling a sliver zero', () => {
    expect([0.2696, 0.1137, 0.034, 0.0004, 0, 1, null].map(formatShare)).toEqual([
      '27%',
      '11%',
      '3%',
      '<1%',
      '0%',
      '100%',
      '—',
    ])
  })
})

describe('netMoves', () => {
  it('is advancing less declining, and unknown on the first day', () => {
    expect(netMoves(day('2026-12-21'))).toBe(250)
    expect(netMoves({ date: '2026-12-21', moves: null, lines: [] })).toBeNull()
  })
})

describe('breadthRows', () => {
  it('counts the days an average still lacks, and says who is in no count', () => {
    const latest = day('2026-12-21', line(5, 900, 100, 7, 2), null, null)
    const rows = breadthRows(latest, [5, 20, 60], 12)
    expect(rows.map((row) => [row.period, row.counts?.share ?? null, row.short])).toEqual([
      [5, 0.9, 0],
      [20, null, 8],
      [60, null, 48],
    ])
    expect(rows[0]!.counts!.hint).toContain('7 家剛好在均線上、2 家資料不滿 5 日')
  })
})

const size = { width: 100, index: [0, 10], shares: [20, 120] } as const
const pointsOf = (segment: string) => segment.split(' ').map((p) => p.split(',').map(Number))

describe('breadthChart', () => {
  const three = [
    day('2026-12-17', null),
    day('2026-12-18', line(5, 1, 3)),
    day('2026-12-21', line(5, 3, 1)),
  ]

  it('keeps what is drawn in place while older days arrive', () => {
    const before = breadthChart(three, [], { ...size, slots: 5 })
    const after = breadthChart([day('2026-12-16', line(5, 1, 1)), ...three], [], {
      ...size,
      slots: 5,
    })
    // 25% and 75% of a 100-high pane from 20 to 120, on the last two of five slots.
    expect(pointsOf(before.shares[0]!.segments[0]!)).toEqual([
      [75, 95],
      [100, 45],
    ])
    expect(after.shares[0]!.segments.at(-1)).toBe(before.shares[0]!.segments[0])
    expect([before.loadedFrom, after.loadedFrom]).toEqual([50, 25])
    expect(breadthChart(three, [], { ...size, slots: 3 }).loadedFrom).toBe(0)
  })

  it('gives an average with a single day a place to put its dot', () => {
    const chart = breadthChart(three.slice(0, 2), [], { ...size, slots: 5 })
    expect(chart.shares[0]!.end).toEqual({ x: 100, y: 95 })
  })

  it('scales the index to its own range and breaks where a close is missing', () => {
    const chart = breadthChart(three, [100, null, 200], { ...size, slots: 3 })
    expect(chart.index.map((s) => pointsOf(s)[0])).toEqual([
      [0, 10],
      [100, 0],
    ])
    // One close says nothing about a trend.
    expect(breadthChart(three, [100, null, null], { ...size, slots: 3 }).index).toEqual([])
  })

  it('finds the day under the pointer, and none over the part not loaded', () => {
    const chart = breadthChart(three, [], { ...size, slots: 5 })
    expect([0, 0.3, 0.5, 0.8, 1].map(chart.dayAt)).toEqual([null, null, 0, 1, 2])
  })
})

describe('monthTicks', () => {
  const days = ['2026-10-30', '2026-11-02', '2026-11-03', '2026-12-01', '2027-01-04', '2027-01-05']
  const list = days.map((date) => ({ date }))

  it('marks where a month begins, and a new year by its number', () => {
    const ticks = monthTicks(list, 11, 0.02)
    expect(ticks.map((t) => t.label)).toEqual(['11月', '12月', '2027'])
    // The six days take the right half of eleven slots.
    expect(ticks[0]!.at).toBeCloseTo(0.6, 10)
  })

  it('names fewer months as they get closer', () => {
    const weekdays: { date: string }[] = []
    for (let at = Date.UTC(2025, 1, 3); weekdays.length < 480; at += 86_400_000) {
      const date = new Date(at)
      if (date.getUTCDay() % 6 > 0) weekdays.push({ date: date.toISOString().slice(0, 10) })
    }
    // 480 days: a month is about 4% of the width, so a 12% gap needs three.
    const ticks = monthTicks(weekdays, 480, 0.12)
    expect(ticks.map((t) => t.label)).toEqual(['4月', '7月', '10月', '2026', '4月', '7月', '10月'])
    expect(monthTicks(weekdays.slice(-60), 60, 0.12).map((t) => t.label)).toEqual(['10月', '11月'])
  })
})

describe('fillFooter', () => {
  const idle = {
    count: 60,
    loaded: 60,
    filling: false,
    progress: null,
    seeding: null,
    waiting: false,
    offline: false,
    failure: null,
    atStart: false,
    page: 60,
    longest: { period: 60, days: 1 },
    source: '證交所',
    start: '2004-02-11',
  }

  it('says how far the loading is, how long it takes and why', () => {
    const footer = fillFooter({ ...idle, filling: true, progress: { saved: 24, count: 60 } })
    expect(footer).toEqual({
      state: 'loading',
      text: '載入中 24／60 天，約 2 分鐘（受證交所查詢頻率限制）',
    })
  })

  it('tells the first download of the whole market from a day at a time', () => {
    const first = { ...idle, filling: true, loaded: 0, waiting: true }
    const text = (stocks: number) => fillFooter({ ...first, seeding: { stocks, total: 1995 } }).text
    expect(text(0)).toBe('正在載入全市場的每日收盤（約 12 秒）')
    expect(text(850)).toBe('正在載入全市場的每日收盤，850／1,995 檔（約 12 秒）')
    expect(text(1995)).toBe('都抓完了，正在整理')
    // Before anything is known it promises neither.
    expect(fillFooter({ ...first, waiting: false }).text).toBe('正在準備每日收盤')
  })

  it('says it takes longer than usual, counting what another page saved so far', () => {
    const footer = fillFooter({ ...idle, filling: true, loaded: 31, waiting: true })
    expect(footer.state).toBe('loading')
    expect(footer.text).toMatch(/^還在等收盤，已有 31／60 天/)
  })

  it('stays out of the way while only the latest day is asked for', () => {
    const footer = fillFooter({ ...idle, filling: true, progress: { saved: 60, count: 60 } })
    expect(footer.state).toBe('load')
  })

  it('offers older days, with the reason while the longest average has no trend yet', () => {
    expect(fillFooter(idle).text).toBe('載入更早 60 天，看 60 日線的走勢（約 3 分鐘）')
    expect(fillFooter({ ...idle, longest: { period: 60, days: 61 } }).text).toBe('載入更早 60 天')
  })

  it('offers nothing older at the exchange’s first day', () => {
    expect(fillFooter({ ...idle, atStart: true })).toEqual({
      state: 'start',
      text: '已到證交所資料的起點（2004/2/11）',
    })
  })

  it('offers older days offline only once everything asked for is there', () => {
    expect(fillFooter({ ...idle, offline: true, loaded: 23 }).state).toBe('offline')
    expect(fillFooter({ ...idle, offline: true }).state).toBe('load')
  })

  it('offers a retry when the loading failed, whatever is loaded', () => {
    const footer = fillFooter({ ...idle, loaded: 12, failure: '證交所沒有回應' })
    expect(footer).toEqual({ state: 'failed', text: '證交所沒有回應，稍後會自動再試 · 立即重試' })
  })
})
