import { describe, expect, it } from 'vitest'

import { NO_STAGES } from '@tickside/core/compute/screening/result'

import { DEFAULT_CHOICE, type Choice } from './screen-choice'
import {
  bonusHint,
  emptyStageTitle,
  patternFinding,
  stageLabels,
  stageWays,
  companyBasis,
  companyFailedText,
  bonusText,
  howManyFit,
  summaryFit,
  emptyTitle,
  findingText,
  failedText,
  haltedText,
  listFooter,
  loadingOf,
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

describe('sortLabel', () => {
  it('names what the order goes by', () => {
    expect(sortLabel('alike', picked('double-bottom'), 0)).toBe('最像')
    expect(sortLabel('alike', picked('channel-up'), 0)).toBe('最明顯')
    // What comes first then is how many of those are met.
    expect(sortLabel('alike', picked('double-bottom'), 2)).toBe('加分最多')
  })
})

const at = (saved: number, count = 140) => ({ venue: 'tse' as const, progress: { saved, count } })

const untold = { valuation: null, report: null, sales: null }
const on = (dates: Record<string, string>) =>
  companyBasis('籌碼', untold, (sheet) => dates[sheet] ?? null)

describe('what is told of companies', () => {
  it('says of when it is, once that is known', () => {
    const latest = { valuation: '2026-12-28', report: '2026-Q3', sales: '2026-11' }
    expect(companyBasis('財報', untold)).toBe('看各公司公布的財報')
    expect(companyBasis('財報', latest)).toBe('看各公司公布的財報，最新是 2026 年第 3 季')
    expect(companyBasis('營收', latest)).toBe('看各公司公布的月營收，最新是 2026 年 11 月')
    expect(companyBasis('估值', latest)).toBe('看 12/28 的本益比、淨值比與殖利率')
    expect([companyBasis('估值', untold), companyBasis('均線', latest)]).toEqual([null, null])
  })
  it('says of which day each of the market’s reports is, as they come out hours apart', () => {
    expect(on({})).toBe('看法人買賣超、外資持股、融資融券、當沖量、主力、大戶持股')
    expect(on({ institutional: '2026-12-29', margin: '2026-12-29' })).toBe(
      '看 12/29 的法人買賣超、融資融券',
    )
    expect(on({ institutional: '2026-12-30', margin: '2026-12-29', dayTrades: '2026-12-29' })).toBe(
      '看 12/30 的法人買賣超，12/29 的融資融券、當沖量',
    )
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
    sheets: [],
    rows: null,
    holderTable: false,
  } as const
  it('says how many stocks have been asked about, and that many go on being asked', () => {
    const asking = (total: number) =>
      loadingOf({
        ...idle,
        shown: true,
        enough: true,
        rows: { dataset: 'brokers', done: 12, total, goesOn: total > 100 },
      })
    expect(asking(86)).toEqual({
      text: '正在查主力，12／86 檔',
      long: { done: 12, total: 86, note: '' },
    })
    expect(asking(430)?.long?.note).toContain('開著側邊欄就會繼續查')
    // The closes come first: only then is it known which to ask about.
    const filling = [{ venue: 'tse', progress: { saved: 0, count: 140 } }] as const
    const rows = { dataset: 'brokers', done: 0, total: 5, goesOn: false } as const
    expect(loadingOf({ ...idle, filling, rows })?.text).not.toContain('主力')
    // While the exchanges are only asked whether there is another day, it is what goes on.
    const known = { ...idle, shown: true, enough: true, rows }
    for (const progress of [null, { saved: 140, count: 140 }]) {
      const looking = [{ venue: 'tse', progress }] as const
      expect(loadingOf({ ...known, filling: looking })?.text).toBe('正在查主力，0／5 檔')
    }
  })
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

it('says what there is not of an exchange', () => {
  expect(failedText('上櫃', { none: true })).toBe('沒有上櫃的收盤')
  expect(failedText('上櫃', { none: false })).toBe('上櫃的收盤沒有更新')
  expect(failedText('上櫃', { none: true, hourly: true })).toBe('沒有上櫃的 60 分 K')
  expect(failedText('上櫃', { none: false, hourly: true })).toBe('上櫃的 60 分 K 沒有更新')
})

describe('waysOut', () => {
  const names = ['成交熱絡', '多頭吞噬', '站上月線']
  const free = { narrowed: false, strict: false, patternCounts: null }

  const texts = (without: number[], candidates: number) =>
    waysOut({ without, industries: [], candidates }, names, DEFAULT_CHOICE, free).map(
      ({ text }) => text,
    )

  it('names the condition that gives the most back, and never one that gives nothing', () => {
    const ways = waysOut(
      { without: [2, 41, 0], industries: [], candidates: null },
      names,
      DEFAULT_CHOICE,
      free,
    )
    expect(ways).toEqual([
      { kind: 'condition', index: 1, text: '拿掉「多頭吞噬」會有 41 檔' },
      { kind: 'condition', index: 0, text: '拿掉「成交熱絡」會有 2 檔' },
    ])
  })

  it('do not say more than is known where a stock at a time is asked about', () => {
    // None is left to ask about: how many there would be to ask, not to list.
    expect(texts([0, 41, 0], 0)[0]).toBe('拿掉「多頭吞噬」會有 41 檔可以查')
    expect(texts([0, 3, 0], 12)[0]).toBe('拿掉「多頭吞噬」會有 3 檔')
    expect(texts([0, 0, 0], 12)).toEqual(['放寬其他條件，才有更多股票可以查'])
  })

  it('leads to the conditions when leaving out a single one of several is not enough', () => {
    const none = { without: [0, 0, 0], industries: [], candidates: null }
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
    const ways = waysOut({ without: [], industries, candidates: null }, [], DEFAULT_CHOICE, {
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
    const ways = waysOut(
      { without: [0], industries: [], candidates: null },
      ['成交熱絡'],
      DEFAULT_CHOICE,
      {
        narrowed: false,
        strict: true,
        patternCounts,
      },
    )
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
