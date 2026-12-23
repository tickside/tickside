// @vitest-environment happy-dom
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { computed, defineComponent } from 'vue'

import type { StockInstitutionalDay, StockMarginDay } from '@tickside/core/domain/chips'

import { useStockInstitutional, useStockMargin } from './chips'

/**
 * Yahoo's answers in the minutes after publishing, as logged on 2026-12-09 (data-sources §11):
 * 0050's trading went 12/9 → 12/8 → 12/9, its foreign holding 12/9 → missing → 12/9, and the
 * holding was revised later the same evening.
 */
const yahoo = vi.hoisted(() => ({
  institutional: [] as StockInstitutionalDay[][],
  margin: [] as StockMarginDay[][],
}))
vi.mock('@tickside/core/data/sources/yahoo/chips', () => ({
  fetchYahooInstitutionalHistory: vi.fn<() => Promise<StockInstitutionalDay[]>>(async () =>
    yahoo.institutional.shift()!,
  ),
  fetchYahooMarginHistory: vi.fn<() => Promise<StockMarginDay[]>>(async () =>
    yahoo.margin.shift()!,
  ),
}))

vi.mock('./calendars', () => ({
  useMarketCalendars: () => computed(() => ({ tse: new Set() })),
}))

const flow = (net: number) => ({ buy: Math.max(net, 0), sell: Math.max(-net, 0), net })
const trade = (date: string, net: number, foreignHolding: number | null) => ({
  date,
  foreign: flow(net),
  trust: flow(0),
  dealer: flow(0),
  total: flow(net),
  foreignHolding,
})
const dec8 = trade('2026-12-08', -21_570, 0.0278)
const credit = (date: string, balance: number): StockMarginDay => ({
  date,
  margin: { buy: 0, sell: 0, repay: 0, balance, limit: 100_000 },
  short: { buy: 0, sell: 0, repay: 0, balance: 0, limit: 100_000 },
  offset: 0,
  lending: { sell: 0, repay: 0, balance: 0 },
})

function mountQueries() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  let institutional!: ReturnType<typeof useStockInstitutional>
  let margin!: ReturnType<typeof useStockMargin>
  const Host = defineComponent({
    setup() {
      institutional = useStockInstitutional('tse:0050')
      margin = useStockMargin('tse:0050')
      return () => null
    },
  })
  mount(Host, { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } })
  return { institutional: () => institutional, margin: () => margin }
}

describe('chips refetches while Yahoo is publishing', () => {
  it('never goes back to an older day, but takes a same-day revision', async () => {
    yahoo.institutional = [
      [dec8, trade('2026-12-09', -22_496, null)], // 16:45 new trading, holding not yet
      [trade('2026-12-07', 0, 0.0287), dec8], // 16:50 the previous day again
      [dec8, trade('2026-12-09', -22_496, 0.0271)], // 17:55 holding filled in
      [dec8, trade('2026-12-09', -22_496, null)], // 18:00 holding missing again
      [dec8, trade('2026-12-09', -22_496, 0.0282)], // 23:30 holding revised
    ]
    yahoo.margin = []
    const q = mountQueries().institutional()
    await flushPromises()
    const shown = () => [q.data.value?.summary.date, q.data.value?.foreignHolding]
    expect(shown()).toEqual(['2026-12-09', 0.0278])

    await q.refetch()
    expect(shown()).toEqual(['2026-12-09', 0.0278])
    await q.refetch()
    expect(shown()).toEqual(['2026-12-09', 0.0271])
    await q.refetch()
    expect(shown()).toEqual(['2026-12-09', 0.0271])
    await q.refetch()
    expect(shown()).toEqual(['2026-12-09', 0.0282])
  })

  it('keeps the newer margin day when a refetch answers with the day before', async () => {
    yahoo.institutional = []
    yahoo.margin = [
      [credit('2026-12-08', 44_659), credit('2026-12-09', 45_363)],
      [credit('2026-12-05', 1), credit('2026-12-08', 44_659)],
    ]
    const q = mountQueries().margin()
    await flushPromises()
    expect(q.data.value?.summary.date).toBe('2026-12-09')
    await q.refetch()
    expect(q.data.value?.summary).toMatchObject({ date: '2026-12-09' })
  })
})
