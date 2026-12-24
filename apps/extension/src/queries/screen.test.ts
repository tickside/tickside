// @vitest-environment happy-dom
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, ref } from 'vue'

import type { Condition } from '@tickside/core/compute/stock-features/condition'
import type * as RateLimiterModule from '@tickside/core/data/http/rate-limiter'
import type { RankingMarket } from '@tickside/core/domain/ranking'

import type * as ScreenModule from './screen'

/** The network is the only fake, as in `market-breadth.test.ts`. */
vi.mock('@tickside/core/data/http/rate-limiter', async (original) => ({
  ...(await original<typeof RateLimiterModule>()),
  createRateLimiter: () => ({
    schedule: async <T>(task: () => Promise<T>, signal?: AbortSignal) => {
      signal?.throwIfAborted()
      return task()
    },
  }),
}))
vi.mock('@tickside/core/services/calendars', () => ({
  fetchTaiwanHolidays: async () => [],
  usHolidayCalendar: () => new Set<string>(),
}))

const LAST = '20261221'
let requested: string[]
/** `null`: not out yet. */
let twse: (date: string) => [code: string, close: number, turnover: number][] | null

let useScreen: typeof ScreenModule.useScreen
beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.stubGlobal('IDBKeyRange', IDBKeyRange)
  vi.useFakeTimers({
    toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'],
    shouldAdvanceTime: true,
    now: new Date('2026-12-21T18:00:00+08:00'),
  })
  requested = []
  // 1101 closes above its average on the last day, 1102 below it, 1103 far above it.
  twse = (date) =>
    date === LAST
      ? [
          ['1101', 110, 5],
          ['1102', 90, 9],
          ['1103', 150, 7],
        ]
      : [
          ['1101', 100, 1],
          ['1102', 100, 1],
          ['1103', 100, 1],
        ]
  vi.stubGlobal('fetch', async (url: string) => {
    const date = new URL(url).searchParams.get('date')
    if (date === null || !url.includes('twse')) {
      return Response.json({ stat: '很抱歉，沒有符合條件的資料!' })
    }
    requested.push(date)
    const rows = twse(date)
    if (!rows) return Response.json({ stat: '很抱歉，沒有符合條件的資料!' })
    const fields = ['證券代號', '成交股數', '成交金額', '開盤價', '最高價', '最低價', '收盤價']
    const data = rows.map(([code, close, turnover]) => {
      const price = String(close)
      return [code, '1000', String(turnover), price, price, price, price]
    })
    return Response.json({ stat: 'OK', date, tables: [{ fields, data }] })
  })
  vi.resetModules()
  ;({ useScreen } = await import('./screen'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const above: Condition = { feature: 'above-ma', slots: { days: 20 } }
const surge: Condition = { metric: 'change', op: '>', than: 0.3 }

function open(first: readonly Condition[], of: RankingMarket = 'tse') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const conditions = ref(first)
  let screen!: ReturnType<typeof useScreen>
  const Host = defineComponent({
    setup() {
      screen = useScreen(of, conditions)
      return () => null
    },
  })
  const wrapper = mount(Host, { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } })
  return {
    screen,
    conditions,
    ids: () => screen.result.value.rows.map(({ id }) => id),
    done: () =>
      vi.waitFor(
        () => {
          expect(screen.filling.value).toEqual([])
          expect(screen.result.value.date).not.toBeNull()
        },
        { timeout: 5000 },
      ),
    leave: () => wrapper.unmount(),
  }
}

describe('useScreen', () => {
  it('asks for nothing until there is a condition', async () => {
    const page = open([])
    await vi.advanceTimersByTimeAsync(10_000)
    expect(requested).toEqual([])
    expect(page.screen.result.value).toMatchObject({ date: null, rows: [] })
    page.leave()
  })

  it('finds those that meet every condition, the most traded first', async () => {
    const page = open([above])
    expect(page.screen.complete.value).toBe(false)
    await page.done()
    await vi.waitFor(() => expect(page.screen.complete.value).toBe(true))
    expect(page.screen.result.value).toMatchObject({
      date: '2026-12-21',
      days: 60,
      unknown: 0,
      alone: [2],
    })
    expect(page.ids()).toEqual(['tse:1103', 'tse:1101'])
    expect(page.screen.result.value.rows[1]).toMatchObject({ close: 110, turnover: 5 })
    expect(page.screen.result.value.rows[1]!.change).toBeCloseTo(0.1, 10)
    // Another condition over the same days is worked out here, without a request.
    const before = requested.length
    page.conditions.value = [above, surge]
    await vi.waitFor(() => expect(page.ids()).toEqual(['tse:1103']))
    expect(page.screen.result.value.alone).toEqual([2, 1])
    expect(requested).toHaveLength(before)
    page.leave()
  })

  it('goes back for the days a longer condition takes, and only those', async () => {
    const page = open([above])
    await page.done()
    expect(new Set(requested).size).toBe(60)
    page.conditions.value = [{ feature: 'above-ma', slots: { days: 70 } }]
    await vi.waitFor(() => expect(new Set(requested).size).toBe(70), { timeout: 5000 })
    await page.done()
    await vi.waitFor(() => expect(page.ids()).toEqual(['tse:1103', 'tse:1101']))
    expect(page.screen.daysNeeded.value).toBe(70)
    page.leave()
  })

  it('tells of a stock that skipped a day from older days already kept', async () => {
    const all = twse
    // 1101 did not trade on one of the last days.
    twse = (date) => all(date)?.filter(([code]) => code !== '1101' || date !== '20261210') ?? null
    const sixty: Condition = { feature: 'above-ma', slots: { days: 60 } }
    const first = open([sixty])
    await first.done()
    await vi.waitFor(() => expect(first.screen.complete.value).toBe(true))
    expect(first.screen.result.value.unknown).toBe(1)
    first.conditions.value = [{ feature: 'above-ma', slots: { days: 70 } }]
    await vi.waitFor(() => expect(new Set(requested).size).toBe(70), { timeout: 5000 })
    first.leave()
    const again = open([sixty])
    await again.done()
    await vi.waitFor(() => expect(again.ids()).toEqual(['tse:1103', 'tse:1101']))
    expect(again.screen.result.value.unknown).toBe(0)
    again.leave()
  })

  it('screens the day before while the latest is not out, and says which is missing', async () => {
    const all = twse
    twse = (date) => (date === LAST ? null : all(date))
    const page = open([above])
    await page.done()
    expect(page.screen.result.value.date).toBe('2026-12-18')
    expect(page.screen.awaiting.value).toBe('2026-12-21')
    page.leave()
  })

  it('says so when an exchange cannot be reached', async () => {
    twse = () => {
      throw new Error('offline')
    }
    const page = open([above])
    await vi.waitFor(() => expect(page.screen.failed.value).toHaveLength(1))
    expect(page.screen.failed.value[0]).toMatchObject({ venue: 'tse' })
    page.leave()
  })
})
