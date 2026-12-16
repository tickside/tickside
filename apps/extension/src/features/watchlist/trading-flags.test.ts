import { describe, expect, it } from 'vitest'

import type { TradingFlags } from '@tickside/core/compute/trading-flags'

import {
  flagsView,
  leadAndTagWidth,
  tagRoomFor,
  joinNotes,
  unknownMarkets,
  unknownNote,
  unreadNote,
} from './trading-flags'

const disposition = (over: Partial<NonNullable<TradingFlags['disposition']>> = {}) => ({
  id: 'tse:2313' as const,
  announced: '2026-12-03',
  from: '2026-12-04',
  to: '2026-12-10',
  measure: '第一次處置',
  reason: '連續三次',
  matchEveryMinutes: 2,
  state: 'active' as const,
  ...over,
})

const attention = (announced: string, reason: string) => ({
  id: 'otc:5490' as const,
  announced,
  reason,
})

describe('flagsView', () => {
  it('has nothing to show for a security with neither flag', () => {
    expect(flagsView(undefined)).toBeNull()
    expect(flagsView({ attention: [], disposition: null, warning: null })).toBeNull()
  })

  it('states a disposition by its measure, period and matching interval', () => {
    const view = flagsView({ attention: [], disposition: disposition(), warning: null })!
    expect(view.primary).toEqual({ kind: 'disposition', text: '處置' })
    expect(view.lines).toEqual([
      {
        tag: view.primary,
        summary: '第一次處置，12/4–12/10，約每 2 分鐘撮合一次',
        reasons: ['原因：連續三次'],
      },
    ])
  })

  it('leaves the interval out when the exchange does not state one', () => {
    const view = flagsView({
      attention: [],
      disposition: disposition({ matchEveryMinutes: null }),
      warning: null,
    })!
    expect(view.lines[0]!.summary).toBe('第一次處置，12/4–12/10')
  })

  it('tells a disposition that has not started from one in force', () => {
    const view = flagsView({
      attention: [],
      disposition: disposition({ from: '2026-12-11', to: '2026-12-17', state: 'upcoming' }),
      warning: null,
    })!
    expect(view.primary).toEqual({ kind: 'upcoming', text: '將處置' })
    expect(view.lines[0]!.summary).toBe('第一次處置，12/11 起至 12/17，約每 2 分鐘撮合一次')
  })

  it('ends an attention period on the next trading day, past weekends and holidays', () => {
    // 2026-12-11 is a Friday: the period runs over the weekend to Monday.
    const friday = flagsView({
      attention: [attention('2026-12-11', '漲幅')],
      disposition: null,
      warning: null,
    })!
    expect(friday.lines[0]!.summary).toBe('12/11 公告，注意到 12/14')
    const beforeHoliday = flagsView(
      { attention: [attention('2026-12-09', '漲幅')], disposition: null, warning: null },
      new Set(['2026-12-10']),
    )!
    expect(beforeHoliday.lines[0]!.summary).toBe('12/9 公告，注意到 12/11')
  })

  it('lists every clause of the reason, and every notice newest first after the disposition', () => {
    const view = flagsView({
      attention: [
        attention('2026-12-10', '漲幅達35.44%(第一款)\n週轉率達34.42%(第四款)'),
        attention('2026-12-09', '當日沖銷(第十三款)'),
      ],
      disposition: disposition({ id: 'otc:5490' }),
      warning: null,
    })!
    // The row has room for one tag: the disposition; the header shows each kind once.
    expect(view.primary.kind).toBe('disposition')
    expect(view.tags.map((tag) => tag.text)).toEqual(['處置', '注意'])
    expect(view.lines.map((line) => line.reasons)).toEqual([
      ['原因：連續三次'],
      ['漲幅達35.44%(第一款)', '週轉率達34.42%(第四款)'],
      ['當日沖銷(第十三款)'],
    ])
    expect(view.hint).toBe(
      [
        '處置：第一次處置，12/4–12/10，約每 2 分鐘撮合一次',
        '原因：連續三次',
        '注意：12/10 公告，注意到 12/11',
        '漲幅達35.44%(第一款)',
        '週轉率達34.42%(第四款)',
        '注意：12/9 公告，注意到 12/10',
        '當日沖銷(第十三款)',
      ].join('\n'),
    )
  })
})

const warning = (listed: string) => ({
  id: 'otc:5490' as const,
  listed,
  situation: '115年12月9日至115年12月10日連續二次',
})

describe('flagsView with a 注意累計 warning', () => {
  it('says which trading day decides, past a weekend, in the exchange count and a caveat', () => {
    // 2026-12-11 is a Friday: one more attention on Monday brings the disposition.
    const view = flagsView({ attention: [], disposition: null, warning: warning('2026-12-11') })!
    expect(view.primary).toEqual({ kind: 'warning', text: '注意累計' })
    expect(view.lines).toEqual([
      {
        tag: view.primary,
        summary: '12/11 公告，12/14 再被公布注意就會處置',
        reasons: ['累計：115年12月9日至115年12月10日連續二次', '實際是否處置，以交易所的公告為準'],
      },
    ])
  })

  it('outranks attention, and gives way to a disposition', () => {
    const noticed = flagsView({
      attention: [attention('2026-12-10', '漲幅')],
      disposition: null,
      warning: warning('2026-12-10'),
    })!
    expect(noticed.primary.kind).toBe('warning')
    expect(noticed.tags.map((tag) => tag.text)).toEqual(['注意累計', '注意'])

    const disposed = flagsView({
      attention: [attention('2026-12-10', '漲幅')],
      disposition: disposition({ id: 'otc:5490', state: 'upcoming' }),
      warning: warning('2026-12-10'),
    })!
    expect(disposed.tags.map((tag) => tag.text)).toEqual(['將處置', '注意累計', '注意'])
    expect(disposed.hint.split('\n')[2]).toBe('注意累計：12/10 公告，12/11 再被公布注意就會處置')
  })
})

describe('unknownMarkets', () => {
  const ids = ['tse:2330', 'otc:5490', 'us:AAPL'] as const

  it('names only the failed markets that have a security on screen', () => {
    expect(unknownMarkets(ids, ['otc'], false)).toEqual(['otc'])
    expect(unknownMarkets(['tse:2330'], ['otc'], false)).toEqual([])
    expect(unknownMarkets(ids, [], false)).toEqual([])
  })

  it('treats a request that failed as a whole as both markets unknown', () => {
    expect(unknownMarkets(ids, [], true)).toEqual(['tse', 'otc'])
  })

  it('ignores indices, which carry no flags', () => {
    expect(unknownMarkets(['tse:t00', 'otc:o00'], ['tse', 'otc'], false)).toEqual([])
  })
})

describe('unknownNote', () => {
  it('says which securities an absent tag says nothing about', () => {
    expect(unknownNote([])).toBeNull()
    expect(unknownNote(['otc'])).toBe(
      '沒有取得櫃買中心的注意、處置名單：上櫃股票沒有標示，不代表沒有被注意或處置',
    )
    expect(unknownNote(['tse', 'otc'])).toContain('證交所與櫃買中心')
    expect(unknownNote(['tse', 'otc'])).toContain('上市櫃股票')
  })

  it('says a 注意累計 list alone is missing, once per market', () => {
    expect(unknownNote([], ['otc'])).toBe(
      '沒有取得櫃買中心的注意累計名單：上櫃股票沒有標示注意累計，不代表不在名單上',
    )
    // A market missing as a whole already says it all.
    expect(unknownNote(['otc'], ['otc'])).toBe(unknownNote(['otc']))
    expect(unknownNote(['otc'], ['tse', 'otc'])).toBe(
      `${unknownNote(['otc'])}。沒有取得證交所的注意累計名單：上市股票沒有標示注意累計，不代表不在名單上`,
    )
  })
})

describe('leadAndTagWidth and tagRoomFor', () => {
  it('needs more room for a longer code or tag, and counts Chinese wider than digits', () => {
    expect(leadAndTagWidth('2330', '注意')).toBe(28 + 4 + 22 + 10)
    expect(leadAndTagWidth('00632R', '注意累計')).toBeGreaterThan(
      leadAndTagWidth('2330', '注意累計'),
    )
    expect(leadAndTagWidth('力特', '注意累計')).toBe(22 + 4 + 44 + 10)
  })

  it('picks the narrowest room that fits, in half rems', () => {
    expect(tagRoomFor(64)).toBe(64)
    expect(tagRoomFor(65)).toBe(72)
    // A tile in four columns of the popup is about 79 px: 力特 and 注意累計 (80) do not fit.
    expect(tagRoomFor(leadAndTagWidth('力特', '注意累計'))).toBe(80)
    // A six-character code beside 注意累計 in a 320 px watchlist row (gap 6).
    expect(tagRoomFor(leadAndTagWidth('00632R', '注意累計', 6))).toBe(104)
    expect(tagRoomFor(500)).toBe(144)
  })
})

const row = (market: 'tse' | 'otc', list: string, id?: `${'tse' | 'otc'}:${string}`) => ({
  market,
  list,
  ...(id ? { id } : {}),
})

describe('unreadNote (ADR 0022)', () => {
  it('puts only the security whose row could not be read in doubt', () => {
    const unread = [row('tse', 'announcement/punish', 'tse:911868')]
    expect(unreadNote(['tse:911868', 'tse:2330'], unread)).toBe(
      '911868 在證交所的處置名單有一列讀不懂：這檔的標示可能不完整',
    )
    // Another security's row says nothing about these.
    expect(unreadNote(['tse:2330', 'otc:6488'], unread)).toBeNull()
  })

  it('puts a market in doubt for a row whose code did not read, only where it is shown', () => {
    const unread = [row('otc', 'bulletin/disposal'), row('otc', 'bulletin/attention')]
    expect(unreadNote(['otc:6488'], unread)).toBe(
      '櫃買中心的注意、處置名單有 2 列讀不懂：部分上櫃股票的標示可能不完整',
    )
    expect(unreadNote(['tse:2330'], unread)).toBeNull()
    // Indices carry no flags.
    expect(unreadNote(['otc:o00'], unread)).toBeNull()
  })

  it('joins with the other notes, one sentence each', () => {
    expect(joinNotes(null, null)).toBeNull()
    expect(joinNotes('甲', null, '乙')).toBe('甲。乙')
  })
})
