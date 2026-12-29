import { describe, expect, it } from 'vitest'

import type { Stage } from '@tickside/core/compute/patterns/stage'
import { NO_STAGES } from '@/queries/screen'

import { DEFAULT_CHOICE, type Choice } from './screen-choice'
import {
  bonusHint,
  emptyStageTitle,
  patternFinding,
  stageHint,
  stageLabels,
  stageText,
  stageWays,
  companyBasis,
  companyFailedText,
  bonusText,
  howManyFit,
  summaryFit,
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
    expect(findingText(picked('channel-up'), '', 1)).toBe('走勢是上升通道')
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
    expect(sortLabel('alike', picked('double-bottom'), 0)).toBe('最像')
    expect(sortLabel('alike', picked('channel-up'), 0)).toBe('最明顯')
    // What comes first then is how many of those are met.
    expect(sortLabel('alike', picked('double-bottom'), 2)).toBe('加分最多')
  })
})

const at = (saved: number, count = 140) => ({ venue: 'tse' as const, progress: { saved, count } })

describe('what is told of companies', () => {
  const none = { valuation: null, report: null, sales: null }
  it('says of when it is, once that is known', () => {
    const latest = { valuation: '2026-12-28', report: '2026-Q3', sales: '2026-11' }
    expect(companyBasis('財報', none)).toBe('看各公司公布的財報')
    expect(companyBasis('財報', latest)).toBe('看各公司公布的財報，最新是 2026 年第 3 季')
    expect(companyBasis('營收', latest)).toBe('看各公司公布的月營收，最新是 2026 年 11 月')
    expect(companyBasis('估值', latest)).toBe('看 12/28 的本益比、淨值比與殖利率')
    expect([companyBasis('估值', none), companyBasis('均線', latest)]).toEqual([null, null])
  })
  it('names what did not come', () => {
    expect(companyFailedText(['earnings'])).toMatch(/^EPS 沒有載入/)
    expect(companyFailedText(['earnings', 'report'])).toMatch(/^EPS、財報沒有載入/)
  })
})

describe('loadingOf', () => {
  it('says what is still to come of the companies, once the closes are in', () => {
    const ready = { ...idle, shown: true, enough: true }
    expect(loadingOf({ ...ready, companies: ['earnings', 'report'] })?.text).toBe(
      '正在載入 EPS、財報',
    )
    expect(loadingOf(ready)).toBeNull()
    // The history takes longer, and is what there is to wait for.
    const filling = [at(100)]
    expect(loadingOf({ ...idle, filling, companies: ['report'] })?.text).toMatch(/^正在從交易所/)
  })
  const idle = {
    fetching: null,
    period: 'd',
    seeding: false,
    filling: [],
    need: 140,
    shown: false,
    enough: false,
    waiting: false,
    companies: [],
  } as const
  it('counts stocks while the whole market comes in, and says what the list is meanwhile', () => {
    const first = { ...idle, seeding: true, fetching: { stocks: 0, total: 1995 } }
    expect(loadingOf(first)?.text).toBe('正在載入全市場一年半的日 K，約半分鐘')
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
  const free = { narrowed: false, strict: false, patternCounts: null }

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
      narrowed: true,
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
      narrowed: false,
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

describe('summaryFit', () => {
  const words = { more: 20, label: 30, tally: 60 }
  const fit = (musts: number[], bonuses: number[], room: number) =>
    summaryFit({ musts, bonuses }, words, room)

  it('goes on with the names of the bonuses once every must is named', () => {
    expect(fit([40, 40], [40, 40], 190)).toEqual({ musts: 2, bonuses: 2 })
    expect(fit([40, 40], [40, 40], 189)).toEqual({ musts: 2, bonuses: 1 })
    expect(fit([], [40], 70)).toEqual({ musts: 0, bonuses: 1 })
    // Not even room for how many: there are still no musts to count.
    expect(fit([], [40], 50)).toEqual({ musts: 0, bonuses: 0 })
  })

  it('keeps room to say that there are bonuses where none can be named', () => {
    // 「+1」 and how many bonuses are 120 with the first, 160 with both.
    expect(fit([40, 40], [40, 40], 160)).toEqual({ musts: 2, bonuses: 0 })
    expect(fit([40, 40], [40, 40], 139)).toEqual({ musts: 1, bonuses: 0 })
    // Without any, that room is theirs.
    expect(fit([40, 40], [], 80)).toEqual({ musts: 2, bonuses: 0 })
  })
})

describe('what of the bonuses a stock meets', () => {
  const bonuses = [
    { name: '爆量', met: true },
    { name: '長紅', met: false },
    { name: 'KD 黃金交叉', met: true },
  ]
  it('is a count, and which', () => {
    expect(bonusText(bonuses)).toBe('符合 2／3')
    expect(bonusHint(bonuses)).toBe('符合的加分條件：爆量、KD 黃金交叉\n沒符合的：長紅')
  })
  it('has no line for what there is none of', () => {
    expect(bonusText([])).toBe('')
    expect(bonusHint(bonuses.filter(({ met }) => met))).toBe('符合的加分條件：爆量、KD 黃金交叉')
    expect(bonusHint(bonuses.filter(({ met }) => !met))).toBe('沒符合的：長紅')
  })
  it('does not call what cannot be told a miss', () => {
    const young = [...bonuses, { name: '在年線之上', met: null }]
    expect(bonusText(young)).toBe('符合 2／4')
    expect(bonusHint(young).split('\n').slice(1)).toEqual([
      '沒符合的：長紅',
      '資料不足的：在年線之上',
    ])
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
    const since = { past: 2 }
    expect(listedAt({ ...up, ...since }, 49)).toEqual({ text: '突破 50 今天跌回', loud: false })
    expect(listedAt({ ...down, ...since }, 51)).toEqual({ text: '跌破 50 今天站回', loud: false })
    expect(listedAt({ ...up, ...since }, 51).text).toBe('突破 50 第 2 天')
    expect(listedAt({ ...down, ...since }, 49).text).toBe('跌破 50 第 2 天')
  })

  it('is said by the closes in full, with the day they are of', () => {
    expect(stageHint(stage({}), '52.3', 'd', '12/28')).toBe(
      '12/28 收盤離突破價 52.3 還差 2.1%，差 3% 以內算接近',
    )
    expect(stageHint(stage({ way: 'down', past: 2 }), '48', 'w', '12/28')).toBe(
      '12/28 收在跌破價 48 之下，連續第 2 週',
    )
    // Hourly bars run on past the day of the closes.
    expect(stageHint(stage({ past: 1 }), '52.3', '60m', '12/28')).toBe(
      '最新一根 60 分 K 收在突破價 52.3 之上，連續第 1 根',
    )
  })
})

const said = (id: string) =>
  (['all', 'forming', 'near-up', 'past-up'] as const).map((one) => patternFinding(id, one))

describe('the stage asked for', () => {
  it('is in what is found', () => {
    expect(said('double-bottom')).toEqual([
      '走勢像 W 底',
      '正在形成 W 底',
      '走勢像 W 底，接近突破',
      '走勢像 W 底，已經突破',
    ])
    expect(said('triangle-symmetric')).toEqual([
      '走勢是三角收斂',
      '正在走三角收斂',
      '正在走三角收斂，接近突破',
      '剛突破三角收斂',
    ])
    expect(said('resistance')).toEqual([
      '有水平壓力',
      '離水平壓力還有距離',
      '接近水平壓力',
      '剛突破水平壓力',
    ])
    expect(patternFinding('triangle-symmetric', 'near-down')).toBe('正在走三角收斂，接近跌破')
    expect(patternFinding('support', 'past-down')).toBe('剛跌破水平支撐')
    expect(findingText(picked('double-top'), '', 1, 'past-down')).toBe('走勢像 M 頭，已經跌破')
    // Of any shape but a pattern there are none.
    expect(findingText({ ...DEFAULT_CHOICE, kind: 'any' }, '', 1, 'past-up')).toBe('符合條件')
  })

  it('leads to the others when nothing is at it', () => {
    const counts = { ...NO_STAGES, forming: 1200, 'past-down': 6 }
    expect(stageWays('triangle-symmetric', 'near-up', counts)).toEqual([
      { kind: 'stage', stage: 'forming', text: '看「形成中」的 1,200 檔' },
      { kind: 'stage', stage: 'past-down', text: '看「已跌破」的 6 檔' },
      { kind: 'stage', stage: 'all', text: '看全部階段的 1,206 檔' },
    ])
    expect(emptyStageTitle('triangle-symmetric', 'near-up', counts)).toBe(
      '沒有「接近突破」的三角收斂，其他階段有 1,206 檔',
    )
    // A single other one is all of them.
    const single = { ...NO_STAGES, 'past-up': 2 }
    expect(stageWays('double-bottom', 'near-up', single).map(({ text }) => text)).toEqual([
      '看「已突破」的 2 檔',
    ])
    expect(emptyStageTitle('double-bottom', 'near-up', single)).toContain('的 W 底，')
    // It is not the stage that nothing is found for.
    expect(stageWays('double-bottom', 'near-up', NO_STAGES)).toEqual([])
    expect(stageWays('double-bottom', 'all', counts)).toEqual([])
  })

  it('is of the price, not of the line, where there is only a line', () => {
    expect(stageLabels('support').forming).toBe('還有距離')
    expect(stageLabels('box').forming).toBe('形成中')
  })
})
