import { describe, expect, it } from 'vitest'

import type { TradingFlags } from '@tickside/core/compute/trading-flags'

import { flagsView, unknownMarkets, unknownNote } from './trading-flags'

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
})
