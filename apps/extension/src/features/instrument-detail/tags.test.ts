import { describe, expect, it } from 'vitest'

import { findFeatures, type Found } from '@tickside/core/compute/stock-features/find'
import type { MonthlyRevenue } from '@tickside/core/domain/fundamentals'
import { TAGS } from '@/features/stock-features/shown'
import { featureText } from '@/features/stock-features/text'
import type { ChangeRow, ChangesView } from '@/features/watchlist/changes'

import { bySide, onePerFamily, tagsOf, type TagsInput } from './tags'

const ID = 'tse:2330'
const TODAY = '2026-12-22'
const dates = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    new Date(Date.parse(TODAY) - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10),
  )
/** What `TAGS` finds in this much foreign trading. */
const flows = (...foreign: number[]): Found[] =>
  findFeatures(
    { institutional: { date: dates(foreign.length), foreign, trust: foreign.map(() => 0) } },
    TAGS,
  )
const viewOf = (found: Found[], over: Partial<ChangeRow> = {}): ChangesView => ({
  day: TODAY,
  isToday: true,
  stocks: [
    {
      id: ID,
      name: '台積電',
      held: false,
      brief: null,
      rows: found.map((one) => ({
        ...featureText(one),
        found: one,
        target: 'institutional',
        earlier: false,
        date: null,
        ...over,
      })),
    },
  ],
  following: [],
  changed: 0,
  checking: false,
  gaps: [],
  priceOnly: false,
  notYet: [],
})
const tags = (over: Partial<TagsInput>) =>
  tagsOf({ id: ID, view: viewOf([]), revenue: [], today: TODAY, ...over })

const revenue = (latest: number): MonthlyRevenue[] =>
  Array.from({ length: 60 }, (_, n) => ({
    month: new Date(Date.UTC(2026, 10 - n, 1)).toISOString().slice(0, 7),
    revenue: n === 0 ? latest : 20e9,
    ytd: null,
    mom: null,
    yoy: 0.245,
    ytdYoy: null,
  }))

const texts = (view: ChangesView) => tags({ view }).map(({ text }) => text)

describe('tagsOf', () => {
  it('has none when there is nothing to say', () => {
    expect(tags({ revenue: revenue(19e9) })).toEqual([])
  })

  it('names a run from its third day without its length, which is with the figures', () => {
    expect(tags({ view: viewOf(flows(-5, 5, 6)) })).toEqual([])
    expect(tags({ view: viewOf(flows(-5, 5, 6, 7)) })).toMatchObject([
      { text: '外資連買', side: 'up', title: '外資連買 3 天', detail: '這段期間共買超 18 張' },
    ])
    expect(tags({ view: viewOf(flows(...Array.from({ length: 66 }, () => -2))) })[0]).toMatchObject(
      {
        text: '外資連賣',
        title: '外資連賣 66 天以上',
      },
    )
  })

  it('keeps the month and the size of a record revenue off the tag', () => {
    expect(tags({ revenue: revenue(25e9) })).toMatchObject([
      {
        text: '營收新高',
        title: '11 月營收創近 5 年新高',
        detail: '250.0 億元，年增 24.5%',
        target: 'revenue',
        date: null,
      },
    ])
  })

  it('puts what began today before what still holds, but not yesterday’s news', () => {
    const [run] = flows(-5, 5, 6, 7, 8)
    const [turn] = findFeatures(
      {
        institutional: {
          date: dates(6),
          foreign: dates(6).map(() => 0),
          trust: [5, 6, 4, 7, 5, -6],
        },
      },
      TAGS,
    )
    expect([run!.isNew, turn!.isNew]).toEqual([false, true])
    expect(texts(viewOf([run!, turn!]))).toEqual(['投信轉賣', '外資連買'])
    expect(texts(viewOf([run!, turn!], { earlier: true }))).toEqual(['外資連買', '投信轉賣'])
  })

  it('never puts a figure or a date on a tag', () => {
    const quiet = Array.from({ length: 60 }, (_, i) => (i % 2 ? 10 : -10))
    const all = tags({
      view: viewOf([...flows(...quiet, 500), ...flows(-5, 5, 6, 7)]),
      revenue: revenue(25e9),
    })
    expect(all.length).toBeGreaterThanOrEqual(3)
    expect(all.filter(({ text }) => /\d/.test(text))).toEqual([])
  })
})

describe('the tags shown', () => {
  const quiet = Array.from({ length: 57 }, (_, i) => (i % 2 ? 10 : -10))
  const both = tags({ view: viewOf(flows(...quiet, -5, 20, 20, 40)) })

  it('are one of each family, the more telling', () => {
    expect(both.map(({ text }) => text)).toEqual(['外資大買', '外資連買'])
    expect(onePerFamily(both).map(({ text }) => text)).toEqual(['外資大買'])
  })

  it('are told side by side when opened', () => {
    const revenueTag = tags({ revenue: revenue(25e9) })
    const sold = tags({ view: viewOf(flows(5, -5, -6, -7)) })
    expect(
      bySide([...sold, ...revenueTag]).map(({ title, tags: list }) => [title, list.length]),
    ).toEqual([
      ['偏多', 1],
      ['偏空', 1],
    ])
  })
})
