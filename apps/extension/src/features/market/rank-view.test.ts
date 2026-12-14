import { describe, expect, it } from 'vitest'

import type { CmoneyGroup } from '@/queries/cmoney-groups'

import {
  cmoneyDateLabel,
  cmoneyItems,
  conceptRows,
  industryName,
  nextRankSort,
  rankingStamp,
  rankItems,
  rankSortOf,
  type RankItem,
} from './rank-view'

const item = (name: string, day: number | null, extra: Partial<RankItem> = {}): RankItem => ({
  key: name,
  name,
  values: { day, month: day === null ? null : -day },
  ...extra,
})

const names = (rows: { item: RankItem }[]) => rows.map((r) => r.item.name)

describe('rankItems', () => {
  const items = [
    item('A', 0.01),
    item('B', -0.02),
    item('C', null),
    item('D', 0.03),
    item('E', 0.05, { missing: true }),
    item('F', 0.01),
  ]

  it('sorts by the column, figures first, then no figure, then missing, both by name', () => {
    const desc = rankItems(items, { column: 'day', direction: 'desc' }, 'day')
    expect(names(desc)).toEqual(['D', 'A', 'F', 'B', 'C', 'E'])
    // Weakest first still keeps the gaps last: a missing group is not the weakest.
    const asc = rankItems(items, { column: 'day', direction: 'asc' }, 'day')
    expect(names(asc)).toEqual(['B', 'A', 'F', 'D', 'C', 'E'])
  })

  it('counts places from the strongest whatever the order, ties sharing a place', () => {
    const asc = rankItems(items, { column: 'day', direction: 'asc' }, 'day')
    expect(asc.map((r) => [r.item.name, r.rank])).toEqual([
      ['B', 4],
      ['A', 2],
      ['F', 2],
      ['D', 1],
      ['C', null],
      // A missing group has no place even with a figure in hand.
      ['E', null],
    ])
  })

  it('ranks by another column than the order when sorted by name', () => {
    const byName = rankItems(items, { column: 'name', direction: 'asc' }, 'month')
    expect(byName.find((r) => r.item.name === 'B')?.rank).toBe(1)
  })
})

const t = (iso: string) => new Date(`${iso}+08:00`)

describe('rankingStamp', () => {
  it('gives the time of a ranking fetched while stocks traded, with its date once a day old', () => {
    const at = t('2026-12-14T10:42:00').getTime()
    expect(rankingStamp(at, t('2026-12-14T10:45:00'))).toBe('10:42')
    expect(rankingStamp(at, t('2026-12-15T08:00:00'))).toBe('12/14 10:42')
  })

  it('names the session for a ranking fetched outside trading, before the open included', () => {
    expect(rankingStamp(t('2026-12-14T15:00:00').getTime(), t('2026-12-14T15:01:00'))).toBe(
      '12/14 收盤',
    )
    // 08:45: the pre-open auction, still Friday's figures.
    expect(rankingStamp(t('2026-12-14T08:45:00').getTime(), t('2026-12-14T08:46:00'))).toBe(
      '12/11 收盤',
    )
    // A holiday: the session before it.
    expect(
      rankingStamp(
        t('2026-12-14T10:00:00').getTime(),
        t('2026-12-14T10:01:00'),
        new Set(['2026-12-14']),
      ),
    ).toBe('12/11 收盤')
  })
})

describe('rank sorts', () => {
  it('starts a number column strongest first, the name column in order, and flips on repeat', () => {
    const day = { column: 'day', direction: 'desc' } as const
    expect(nextRankSort(day, 'day')).toEqual({ column: 'day', direction: 'asc' })
    expect(nextRankSort(day, 'month')).toEqual({ column: 'month', direction: 'desc' })
    expect(nextRankSort(day, 'name')).toEqual({ column: 'name', direction: 'asc' })
  })

  it('takes a stored sort only for a column the list has', () => {
    const fallback = { column: 'day', direction: 'desc' } as const
    expect(rankSortOf({ column: 'week', direction: 'asc' }, ['day', 'month'], fallback)).toBe(
      fallback,
    )
    expect(rankSortOf({ column: 'month', direction: 'up' }, ['day', 'month'], fallback)).toBe(
      fallback,
    )
    expect(rankSortOf({ column: 'month', direction: 'asc' }, ['day', 'month'], fallback)).toEqual({
      column: 'month',
      direction: 'asc',
    })
  })
})

const group = (name: string) => ({ kind: 'concept' as const, name })

describe('conceptRows', () => {
  const all = ['AI人工智慧', '低軌衛星', '5G', '眼球商機'].map(group)
  const change = (name: string, day: number | null) => ({
    group: group(name),
    changeRatio: day,
    monthChangeRatio: 0.01,
  })
  const day = { column: 'day', direction: 'desc' } as const

  it('lists every concept once ranked, the ones the ranking missed last and marked', () => {
    const { rows, pending } = conceptRows({
      names: all,
      ranking: {
        concepts: [change('低軌衛星', 0.02), change('AI人工智慧', 0.01), change('5G', null)],
        missing: ['眼球商機'],
        failed: 1,
      },
      top: undefined,
      sort: day,
      filter: '',
    })
    expect(pending).toBeNull()
    expect(names(rows)).toEqual(['低軌衛星', 'AI人工智慧', '5G', '眼球商機'])
    expect(rows.at(-1)?.item.missing).toBe(true)
  })

  it('keeps a filtered concept’s place in the whole ranking', () => {
    const { rows } = conceptRows({
      names: all,
      ranking: {
        concepts: [change('低軌衛星', 0.02), change('AI人工智慧', 0.01)],
        missing: [],
        failed: 0,
      },
      top: undefined,
      sort: day,
      filter: 'ai',
    })
    expect(rows.map((r) => [r.item.name, r.rank])).toEqual([['AI人工智慧', 2]])
  })

  it('shows Yahoo’s five best while the ranking loads, only in the order they answer', () => {
    const top = [change('低軌衛星', 0.02), change('AI人工智慧', 0.01)]
    const loading = conceptRows({ names: all, ranking: undefined, top, sort: day, filter: '' })
    expect(names(loading.rows)).toEqual(['低軌衛星', 'AI人工智慧'])
    expect(loading.rows.every((r) => r.item.pending)).toBe(true)
    expect(loading.pending).toBe(2)
    // Weakest first: the five best say nothing about the weakest, so nothing is shown yet.
    const weakest = conceptRows({
      names: all,
      ranking: undefined,
      top,
      sort: { column: 'day', direction: 'asc' },
      filter: '',
    })
    expect(weakest.rows).toEqual([])
    expect(weakest.pending).toBe(4)
  })
})

const cmoney = (id: string, kind: CmoneyGroup['kind'], name: string): CmoneyGroup => ({
  id,
  kind,
  name,
  codes: ['2330'],
  change: kind === 'conglomerate' ? null : { day: 0.01, week: null, month: 0.02 },
  marketChange: null,
})

describe('CMoney rows', () => {
  it('takes one family, with its index figures', () => {
    const items = cmoneyItems(
      [cmoney('C1', 'concept', 'CoWoS'), cmoney('C2', 'industry', '電子上游-ABF')],
      'industry',
    )
    expect(items).toEqual([
      expect.objectContaining({
        key: 'C2',
        name: '電子上游-ABF',
        values: { day: 0.01, week: null, month: 0.02 },
      }),
    ])
  })

  it('splits an industry into itself and its place in the chain', () => {
    expect(industryName('電子上游-IC-設計')).toEqual({ main: 'IC-設計', chain: '電子上游' })
    expect(industryName('金融')).toEqual({ main: '金融', chain: '' })
    expect(industryName('-x')).toEqual({ main: '-x', chain: '' })
  })
})

const at = (iso: string) => new Date(`${iso}+08:00`)

describe('cmoneyDateLabel', () => {
  it('dates the figures by their session, and says when a newer one is still to come', () => {
    // Monday 12/14 in the session: Friday's figures are the latest there can be.
    expect(cmoneyDateLabel('2026-12-11', at('2026-12-14T10:00:00'))).toEqual({
      text: '12/11 收盤',
      behind: null,
    })
    // After Monday's close, before CMoney switches.
    expect(cmoneyDateLabel('2026-12-11', at('2026-12-14T15:00:00'))).toEqual({
      text: '12/11 收盤',
      behind: '今天的還沒更新',
    })
    expect(cmoneyDateLabel('2026-12-14', at('2026-12-14T18:00:00'))).toEqual({
      text: '12/14 收盤',
      behind: null,
    })
    // Tuesday morning, Monday's still not out.
    expect(cmoneyDateLabel('2026-12-11', at('2026-12-15T08:00:00')).behind).toBe('12/14 的還沒更新')
  })

  it('says the date is unknown rather than guess one', () => {
    expect(cmoneyDateLabel(null, at('2026-12-14T18:00:00'))).toEqual({
      text: '日期無法確定',
      behind: null,
    })
  })
})
