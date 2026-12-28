import { describe, expect, it } from 'vitest'

import { DEFAULT_CHOICE, type Choice } from './screen-choice'
import {
  howManyFit,
  emptyTitle,
  findingText,
  haltedText,
  listFooter,
  loadingOf,
  matchText,
  sortLabel,
  waysOut,
} from './screen-view'

const picked = (pattern: string): Choice => ({ ...DEFAULT_CHOICE, pattern })

describe('findingText', () => {
  it('goes after a count, whatever is looked for', () => {
    expect(findingText(picked('double-bottom'), '', 1)).toBe('走勢像 W 底')
    expect(findingText(picked('head-shoulders-bottom'), '', 1)).toBe('走勢像頭肩底')
    expect(findingText(picked('channel-up'), '', 1)).toBe('正在走上升通道')
    expect(findingText({ ...DEFAULT_CHOICE, kind: 'like' }, '台積電', 0)).toBe('最近的走勢像台積電')
    expect(findingText({ ...DEFAULT_CHOICE, kind: 'any' }, '', 0)).toBe('有成交')
  })

  it('does not claim there is no such shape when a condition may be why', () => {
    expect(emptyTitle('走勢像 W 底', false)).toBe('沒有股票走勢像 W 底')
    expect(emptyTitle('走勢像 W 底', true)).toBe('沒有股票走勢像 W 底，又符合條件')
  })
})

describe('matchText', () => {
  it('gives likeness for shapes, and touches for lines: their score only orders them', () => {
    expect(matchText({ from: 0, score: 0.874, lines: [] })).toBe('像 87')
    expect(matchText({ from: 0, score: 0.874, lines: [], touches: 4 })).toBe('碰過 4 次')
    expect(matchText({ from: 0, score: 0.874, lines: [], touches: 0 })).toBe('')
    expect(matchText(null)).toBe('')
  })

  it('names the order the same way', () => {
    expect(sortLabel('alike', picked('double-bottom'))).toBe('最像')
    expect(sortLabel('alike', picked('channel-up'))).toBe('最明顯')
  })
})

const at = (saved: number, count = 140) => ({ venue: 'tse' as const, progress: { saved, count } })

describe('loadingOf', () => {
  const idle = {
    fetching: null,
    period: 'd',
    seeding: false,
    filling: [],
    need: 140,
    shown: false,
    enough: false,
    waiting: false,
  } as const
  it('counts stocks while the whole market comes in, and says what the list is meanwhile', () => {
    const first = { ...idle, seeding: true, fetching: { stocks: 0, total: 1995 } }
    expect(loadingOf(first)?.text).toBe('正在載入全市場一年半的日 K，約 12 秒')
    const shown = loadingOf({ ...first, shown: true, fetching: { stocks: 850, total: 1995 } })
    expect(shown?.text).toBe('已比對 850／1,995 檔，成交值大的先列')
    expect(shown?.long).toMatchObject({ done: 850, total: 1995 })
    expect(loadingOf({ ...first, fetching: { stocks: 1995, total: 1995 } })?.long).toBeNull()
  })

  it('says it is the hourly bars that are coming, before any are', () => {
    const hours = { ...idle, period: '60m', shown: true, enough: true } as const
    const none = loadingOf({ ...hours, fetching: { stocks: 0, total: 0 } })
    expect(none?.text).toBe('正在載入全市場的 60 分 K，約 12 秒')
    const some = loadingOf({ ...hours, fetching: { stocks: 600, total: 1995 } })
    expect(some?.text).toBe('正在載入 60 分 K，600／1,995 檔')
  })

  it('goes by the exchange furthest behind when they are asked a day at a time', () => {
    const slow = loadingOf({ ...idle, filling: [at(120), at(20)] })
    expect(slow?.text).toBe('正在從交易所下載，20／140 天，約 5 分鐘')
    expect(slow?.long).toMatchObject({ done: 20, total: 140 })
  })

  it('makes little of the day a normal visit adds, but not of the last days of a first one', () => {
    const later = { ...idle, shown: true, enough: true }
    expect(loadingOf({ ...later, filling: [at(139)] })).toEqual({
      text: '正在補上最近幾天的收盤',
      long: null,
    })
    expect(loadingOf({ ...later, filling: [at(140)] })).toBeNull()
    expect(loadingOf({ ...idle, filling: [at(139)] })?.long).not.toBeNull()
  })

  it('never waits in silence, nor longer than usual without a word on it', () => {
    const other = [{ venue: 'tse' as const, progress: null }]
    expect(loadingOf({ ...idle, filling: other })?.text).toBe('正在準備收盤資料')
    expect(loadingOf({ ...idle, filling: other, waiting: true })?.text).toContain('還在等')
    // Not as if what is listed already were nothing.
    expect(loadingOf({ ...idle, filling: other, waiting: true, shown: true })?.text).toBe(
      '其他天的資料還在補，檔數可能會變',
    )
    expect(loadingOf(idle)).toBeNull()
    expect(loadingOf({ ...idle, waiting: true })?.text).toBe('正在準備收盤資料')
    expect(loadingOf({ ...idle, waiting: true, shown: true, enough: true })).toBeNull()
  })
})

it('says how far the days go when they stopped coming, and why', () => {
  const partly = { days: 28, need: 140 }
  expect(haltedText({ ...partly, online: false }, ['連線失敗'])).toBe(
    '目前沒有網路，只有 28／140 天的收盤，連上後會接著補',
  )
  expect(haltedText({ ...partly, online: true }, ['證交所沒有回應'])).toBe(
    '只有 28／140 天的收盤（證交所沒有回應）',
  )
})

describe('waysOut', () => {
  const names = ['成交熱絡', '多頭吞噬', '站上月線']
  const free = { industry: null, strict: false, patternCounts: null }

  it('names the condition that gives the most back, and never one that gives nothing', () => {
    const ways = waysOut({ without: [2, 41, 0], industries: [] }, names, DEFAULT_CHOICE, free)
    expect(ways).toEqual([
      { kind: 'condition', index: 1, text: '拿掉「多頭吞噬」會有 41 檔' },
      { kind: 'condition', index: 0, text: '拿掉「成交熱絡」會有 2 檔' },
    ])
  })

  it('leads to the conditions when leaving out a single one of several is not enough', () => {
    const none = { without: [0, 0, 0], industries: [] }
    const kinds = (own: readonly string[], choice = DEFAULT_CHOICE) =>
      waysOut(none, own, choice, free).map(({ kind }) => kind)
    expect(kinds(names)).toContain('conditions')
    expect(kinds(names, { ...DEFAULT_CHOICE, kind: 'any' })).toEqual(['conditions'])
    // The only one is not to blame then.
    expect(kinds(names.slice(0, 1))).not.toContain('conditions')
  })

  it('counts what all industries together would give', () => {
    const industries = [
      { name: '半導體業', count: 12 },
      { name: '航運業', count: 3 },
    ]
    const ways = waysOut({ without: [], industries }, [], DEFAULT_CHOICE, {
      ...free,
      industry: '水泥工業',
    })
    expect(ways).toEqual([{ kind: 'industry', text: '不限產業會有 15 檔' }])
  })

  it('offers patterns that are there when nothing left out would help', () => {
    const patternCounts = new Map([
      ['double-bottom', 0],
      ['v-bottom', 41],
      ['double-top', 0],
    ])
    const ways = waysOut({ without: [0], industries: [] }, ['成交熱絡'], DEFAULT_CHOICE, {
      industry: null,
      strict: true,
      patternCounts,
    })
    expect(ways).toEqual([
      { kind: 'loosen', text: '比對放寬一點再找' },
      { kind: 'pattern', id: 'v-bottom', text: '改看「V 轉」有 41 檔' },
    ])
  })
})

it('lists on to the last one', () => {
  expect(listFooter(30, 412)).toMatchObject({ state: 'load', loadLabel: '顯示第 31–60 檔' })
  expect(listFooter(390, 412).loadLabel).toBe('顯示第 391–412 檔')
  expect(listFooter(412, 412)).toMatchObject({ state: 'start', status: '已列出全部 412 檔' })
})

describe('howManyFit', () => {
  it('fills the line, and leaves room for the rest only where there is a rest', () => {
    expect(howManyFit([40, 40, 40], 20, 120)).toBe(3)
    // Two and 「+1」 are 100, though the third alone would need 120.
    expect(howManyFit([40, 40, 40], 20, 119)).toBe(2)
    expect(howManyFit([40, 40, 40], 20, 99)).toBe(1)
    expect(howManyFit([40, 40], 20, 30)).toBe(0)
    // Both fit, though the first and 「+1」 would not.
    expect(howManyFit([50, 10], 20, 65)).toBe(2)
    expect(howManyFit([], 20, 30)).toBe(0)
  })
})
