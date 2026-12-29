// @vitest-environment happy-dom
import { onlineManager, QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick, ref } from 'vue'

import type * as RateLimiterModule from '@tickside/core/data/http/rate-limiter'
import type { ListingVenue } from '@tickside/core/domain/market-day'

import type * as MarketBreadthModule from './market-breadth'

/**
 * The network is the only fake: core's sources, backfill and computation, and the database, run
 * for real. Every weekday has data; `2330` gains 1 a day.
 */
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

// The days come from the exchange here, as they do past what Yahoo has; `screen.test.ts` covers
// the first download.
vi.mock('./market-seed', async () => {
  const { shallowRef } = await import('vue')
  return {
    seedMarket: async () => ({ venues: ['tse', 'otc'], failures: {} }),
    seedListed: async () => {},
    seedProgress: shallowRef(null),
  }
})

let requested: string[]
let respond: (date: string) => Promise<Response> | Response

const answer = (date: string) =>
  Response.json({
    stat: 'OK',
    date,
    tables: [
      {
        fields: ['證券代號', '成交股數', '成交金額', '開盤價', '最高價', '最低價', '收盤價'],
        data: [['2330', '1', '1', '1', '1', '1', String(Number(date) - 20_260_000)]],
      },
    ],
  })

function show(first: ListingVenue, days: number) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const venue = ref(first)
  const count = ref(days)
  let breadth!: ReturnType<typeof useMarketBreadth>
  const Host = defineComponent({
    setup() {
      breadth = useMarketBreadth(venue, count)
      return () => null
    },
  })
  const wrapper = mount(Host, { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } })
  return { breadth, venue, count, leave: () => wrapper.unmount() }
}

let useMarketBreadth: typeof MarketBreadthModule.useMarketBreadth

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.stubGlobal('IDBKeyRange', IDBKeyRange)
  vi.useFakeTimers({
    toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'],
    shouldAdvanceTime: true,
    now: new Date('2026-12-21T18:00:00+08:00'),
  })
  requested = []
  respond = answer
  vi.stubGlobal('fetch', async (url: string) => {
    const date = new URL(url).searchParams.get('date')
    if (date === null || !url.includes('twse')) {
      return Response.json({ stat: '很抱歉，沒有符合條件的資料!' })
    }
    requested.push(date)
    return respond(date)
  })
  vi.resetModules()
  ;({ useMarketBreadth } = await import('./market-breadth'))
})
afterEach(() => {
  onlineManager.setOnline(true)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const dates = (breadth: ReturnType<typeof useMarketBreadth>) =>
  breadth.days.value.map((day) => day.date)

describe('useMarketBreadth', () => {
  it('fills the days asked for, then reads them from the database', async () => {
    const first = show('tse', 6)
    await vi.waitFor(() => expect(first.breadth.days.value).toHaveLength(6))
    expect(dates(first.breadth)).toEqual([
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-21',
    ])
    expect(first.breadth.days.value.at(-1)).toMatchObject({
      moves: { up: 1, down: 0, unchanged: 0 },
      lines: [{ period: 5, above: 1, below: 0 }, null, null],
    })
    expect(first.breadth.filling.value).toBe(false)
    first.leave()

    requested = []
    const again = show('tse', 6)
    await vi.waitFor(() => expect(again.breadth.days.value).toHaveLength(6))
    expect(requested).toEqual([])
    again.leave()
  })

  it('asks for the older days only when more are wanted', async () => {
    const { breadth, count, leave } = show('tse', 2)
    await vi.waitFor(() => expect(breadth.days.value).toHaveLength(2))
    requested = []
    count.value = 4
    await vi.waitFor(() => expect(breadth.days.value).toHaveLength(4))
    expect(requested).toEqual(['20261217', '20261216'])
    leave()
  })

  it('stops asking once nothing shows it', async () => {
    const second = Promise.withResolvers<void>()
    respond = async (date) => {
      if (requested.length === 2) await second.promise
      return answer(date)
    }
    const { leave } = show('tse', 6)
    await vi.waitFor(() => expect(requested).toHaveLength(2))
    leave()
    second.resolve()
    await vi.advanceTimersByTimeAsync(20 * 60_000)
    expect(requested).toHaveLength(2)
  })

  it('shows the days it got when a request fails, and goes on from there on retry', async () => {
    respond = (date) => (date === '20261217' ? new Response('busy', { status: 503 }) : answer(date))
    const { breadth, leave } = show('tse', 4)
    await vi.waitFor(() => expect(breadth.error.value).toMatchObject({ kind: 'http' }))
    await vi.waitFor(() => expect(dates(breadth)).toEqual(['2026-12-18', '2026-12-21']))

    requested = []
    respond = answer
    breadth.retry()
    await vi.waitFor(() => expect(breadth.days.value).toHaveLength(4))
    expect(requested).toEqual(['20261217', '20261216'])
    expect(breadth.error.value).toBeNull()
    leave()
  })

  it('says which day is due but not out', async () => {
    respond = (date) =>
      date === '20261221' ? Response.json({ stat: '很抱歉，沒有符合條件的資料!' }) : answer(date)
    const { breadth, leave } = show('tse', 2)
    await vi.waitFor(() => expect(breadth.awaiting.value).toBe('2026-12-21'))
    await vi.waitFor(() => expect(dates(breadth)).toEqual(['2026-12-17', '2026-12-18']))
    leave()
  })
  it('shows the saved days offline', async () => {
    const online = show('tse', 6)
    await vi.waitFor(() => expect(online.breadth.days.value).toHaveLength(6))
    online.leave()

    onlineManager.setOnline(false)
    const { breadth, leave } = show('tse', 6)
    await vi.waitFor(() => expect(breadth.days.value).toHaveLength(6))
    expect(breadth.filling.value).toBe(false)
    leave()
  })

  it('shows days as they come, before the filling ends', async () => {
    const third = Promise.withResolvers<void>()
    respond = async (date) => {
      if (requested.length === 3) await third.promise
      return answer(date)
    }
    const { breadth, leave } = show('tse', 6)
    await vi.waitFor(() => expect(requested).toHaveLength(3))
    await vi.advanceTimersByTimeAsync(4_000)
    await vi.waitFor(() => expect(dates(breadth)).toEqual(['2026-12-18', '2026-12-21']))
    expect(breadth.filling.value).toBe(true)
    expect(breadth.progress.value).toEqual({ saved: 2, count: 6 })
    third.resolve()
    leave()
  })

  it('asks again by itself for a late day, and after a failure', async () => {
    respond = (date) =>
      date === '20261221' ? Response.json({ stat: '很抱歉，沒有符合條件的資料!' }) : answer(date)
    const { breadth, leave } = show('tse', 2)
    await vi.waitFor(() => expect(breadth.awaiting.value).toBe('2026-12-21'))

    respond = () => new Response('busy', { status: 503 })
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    await vi.waitFor(() => expect(breadth.error.value).toMatchObject({ kind: 'http' }))

    respond = answer
    await vi.advanceTimersByTimeAsync(2 * 60_000)
    await vi.waitFor(() => expect(dates(breadth)).toEqual(['2026-12-18', '2026-12-21']))
    leave()
  })

  it('goes on to the next day in a page left open', async () => {
    const { breadth, leave } = show('tse', 2)
    await vi.waitFor(() => expect(breadth.days.value).toHaveLength(2))
    vi.setSystemTime(new Date('2026-12-22T15:01:00+08:00'))
    await vi.advanceTimersByTimeAsync(60_000)
    await vi.waitFor(() => expect(dates(breadth)).toEqual(['2026-12-21', '2026-12-22']))
    leave()
  })

  it('does not show one exchange’s days as another’s', async () => {
    const { breadth, venue, leave } = show('tse', 2)
    await vi.waitFor(() => expect(breadth.days.value).toHaveLength(2))
    venue.value = 'otc'
    await nextTick()
    expect(breadth.days.value).toEqual([])
    leave()
  })

  it('waits for its turn while another page fills', async () => {
    const other = Promise.withResolvers<void>()
    const names: string[] = []
    vi.stubGlobal('navigator', {
      locks: {
        request: async (name: string, _: LockOptions, task: () => Promise<unknown>) => {
          names.push(name)
          await other.promise
          return task()
        },
      },
    })
    const { breadth, leave } = show('tse', 2)
    await vi.waitFor(() => expect(names).toEqual(['market-days:tse']))
    expect(breadth.filling.value).toBe(true)
    expect(breadth.progress.value).toBeNull()
    expect(requested).toEqual([])
    other.resolve()
    await vi.waitFor(() => expect(breadth.days.value).toHaveLength(2))
    leave()
  })
})
