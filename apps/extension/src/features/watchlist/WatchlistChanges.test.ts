// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import type { ChangedStock, ChangeRow, ChangesView } from './changes'
import WatchlistChanges from './WatchlistChanges.vue'

const view = vi.hoisted(() => ({ current: null as unknown }))
vi.mock('./changes', () => ({ changesView: () => view.current }))
vi.mock('@/queries/stock-changes', () => ({
  listingVenueOf: () => 'tse',
  useStockChanges: () =>
    new Proxy({}, { get: (_, key) => (key === 'now' ? ref(new Date()) : ref([])) }),
}))
vi.mock('@/queries/market-phase', () => ({
  useMarketPhases: () => ref(() => ({ trading: false, label: '收盤' })),
}))

const stock = (name: string, brief: string, date: string | null = null): ChangedStock => {
  const row: ChangeRow = {
    brief,
    title: brief,
    detail: '',
    target: 'candles',
    earlier: date !== null,
    date,
    found: {
      id: brief,
      rank: 0,
      name: brief,
      side: 'none',
      family: 'price',
      slots: {},
      date: '2026-12-23',
      isNew: true,
      facts: [],
    },
  }
  return { id: `tse:${name}`, name, rows: [row], brief: row, held: false }
}
/** The closed line, for a view with these parts. */
const line = (over: Partial<ChangesView>) => {
  view.current = {
    day: '2026-12-23',
    isToday: true,
    stocks: [],
    following: [],
    checking: false,
    gaps: [],
    priceOnly: false,
    notYet: [],
    ...over,
  } satisfies ChangesView
  const wrapper = mount(WatchlistChanges, {
    props: { items: [], quotes: {}, quotesPending: false },
  })
  return wrapper
    .findAll('button span')
    .map((part) => part.text())
    .join(' | ')
}

const realtek = stock('瑞昱', '外資買超 60 日最大', '2026-12-22')
const followers = [stock('信驊', '跌破月線'), stock('穩懋', '跌破月線')]

describe('the closed line', () => {
  it('counts the evening before’s chips, and says who only went with the market', () => {
    expect(line({ stocks: [realtek], following: followers })).toBe(
      '今日焦點 1 檔 | 瑞昱 12/22 外資買超 60 日最大 | 另 2 檔跟著盤勢',
    )
  })

  it('never says there is nothing above a list that has something', () => {
    expect(line({ following: followers })).toBe('今日焦點 2 檔 | 信驊、穩懋 跟著盤勢變動')
    expect(line({ following: followers, checking: true })).toBe(
      '今日焦點 2 檔 | 信驊、穩懋 跟著盤勢變動 | 檢查中',
    )
  })

  it('tells nothing from not knowing yet and from not having been told', () => {
    expect(line({})).toBe('今日焦點 | 這組沒有特別的變化')
    expect(line({ checking: true })).toBe('今日焦點 | 檢查中…')
    expect(line({ gaps: ['法人或融資沒讀到：台積電'] })).toBe(
      '今日焦點 | 目前沒有，但有些資料沒讀到',
    )
    expect(line({ stocks: [realtek], gaps: ['x'] })).toMatch(/有缺漏$/)
  })

  it('names the day while the market is shut', () => {
    expect(line({ isToday: false })).toMatch(/^12\/23 焦點/)
  })
})
