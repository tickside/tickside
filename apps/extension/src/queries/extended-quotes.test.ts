// @vitest-environment happy-dom
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, type ComputedRef } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { nyseHolidays } from '@tickside/core/domain/us-holidays'
import type { ExtendedTrade, Quote } from '@tickside/core/domain/quote'

import { extendedPlan, keepNewer } from './extended-quotes'
import { useQuotes } from './quotes'

const access = vi.hoisted(() => ({
  granted: true,
  listeners: [] as (() => void)[],
  checks: 0,
}))
vi.mock('@/platform/permissions', () => ({
  NASDAQ_ORIGINS: ['https://api.nasdaq.com/*'],
  hasHostAccess: vi.fn<() => Promise<boolean>>(async () => {
    access.checks++
    return access.granted
  }),
  requestHostAccess: vi.fn<() => Promise<boolean>>(async () => true),
  onPermissionsChanged: vi.fn<(listener: () => void) => () => void>((listener) => {
    access.listeners.push(listener)
    return () => {}
  }),
}))

vi.mock('./calendars', () => ({
  useMarketCalendars: () =>
    computed(() => ({ tse: new Set(), otc: new Set(), fut: new Set(), us: new Set() })),
}))

const preMarketTrade: ExtendedTrade = {
  session: '盤前',
  price: 348.5298,
  time: Date.parse('2026-12-08T05:21:00-05:00'),
}
const nasdaq = vi.hoisted(() =>
  vi.fn<(ids: readonly string[]) => Promise<Record<string, unknown>>>(),
)
vi.mock('@tickside/core/data/sources/nasdaq/watchlist', () => ({ fetchNasdaqExtended: nasdaq }))

/** AAPL at the 2026-12-07 regular close, as Yahoo reports it after the close. */
const aapl: Quote = {
  id: 'us:AAPL',
  name: '蘋果',
  price: 349.46,
  prevClose: 345.86,
  open: 346,
  high: 350,
  low: 345,
  volume: 30_017_583,
  limitUp: null,
  limitDown: null,
  bids: [],
  asks: [],
  time: Date.parse('2026-12-07T16:00:01-05:00'),
}
vi.mock('@tickside/core/services/quotes', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchQuoteGroup: vi.fn<
    (source: string, ids: InstrumentId[]) => Promise<{ quotes: Record<string, Quote> }>
  >(async (_source, ids) => ({
    quotes: Object.fromEntries(
      ids.map((id) => [id, { ...aapl, id, price: id === 'us:AAPL' ? 349.46 : 23_826 }]),
    ),
  })),
}))

afterEach(() => {
  vi.useRealTimers()
  nasdaq.mockReset()
  access.granted = true
  access.listeners = []
  access.checks = 0
})

async function mountQuotes(
  ids: InstrumentId[],
  extended = true,
): Promise<ComputedRef<Record<string, Quote>>> {
  let data: ComputedRef<Record<string, Quote>> | undefined
  const Probe = defineComponent({
    setup() {
      data = useQuotes(ids, { extended }).data
      return () => h('div')
    },
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  mount(Probe, { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } })
  await flushPromises()
  await vi.advanceTimersByTimeAsync(100)
  await flushPromises()
  return data!
}

/** New York wall time in December (EST, UTC−5). */
const et = (iso: string) => new Date(`${iso}-05:00`)

describe('extendedPlan', () => {
  it('asks once outside the regular session, and keeps asking while an extended one runs', () => {
    expect(extendedPlan(et('2026-12-08T05:30:00'))).toEqual({ fetch: true, poll: true })
    expect(extendedPlan(et('2026-12-08T17:00:00'))).toEqual({ fetch: true, poll: true })
    expect(extendedPlan(et('2026-12-08T22:00:00'))).toEqual({ fetch: true, poll: true })
    // Saturday: Friday's post-market is the last trade; nothing moves until Sunday 21:00.
    expect(extendedPlan(et('2026-12-12T12:00:00'))).toEqual({ fetch: true, poll: false })
  })

  it('never asks during the regular session', () => {
    expect(extendedPlan(et('2026-12-08T11:00:00'))).toEqual({ fetch: false, poll: false })
  })

  it('does not poll the overnight session before a holiday', () => {
    // Christmas Day 2026 is a Friday: no overnight session on Thursday evening.
    const holidays = nyseHolidays(2026)
    expect(extendedPlan(et('2026-12-24T22:00:00'), holidays).poll).toBe(false)
  })
})

describe('useQuotes with extended hours', () => {
  it('adds the pre-market trade to a US stock, set against its regular close', async () => {
    vi.useFakeTimers({
      toFake: ['Date', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'],
    })
    vi.setSystemTime(new Date('2026-12-08T05:30:00-05:00'))
    nasdaq.mockResolvedValue({ 'us:AAPL': preMarketTrade })
    const data = await mountQuotes(['us:AAPL', 'us:^IXIC', 'tse:2330'])
    expect(nasdaq).toHaveBeenCalledWith(['us:AAPL'], expect.anything())
    expect(data.value['us:AAPL']?.price).toBe(349.46)
    expect(data.value['us:AAPL']?.extended).toEqual({
      ...preMarketTrade,
      change: expect.closeTo(348.5298 - 349.46, 8),
    })
    expect(data.value['us:^IXIC']?.extended).toBeUndefined()
  })

  it('does not ask Nasdaq without the permission', async () => {
    access.granted = false
    vi.useFakeTimers({
      toFake: ['Date', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'],
    })
    vi.setSystemTime(new Date('2026-12-08T05:30:00-05:00'))
    const data = await mountQuotes(['us:AAPL'])
    expect(nasdaq).not.toHaveBeenCalled()
    expect(data.value['us:AAPL']?.extended).toBeUndefined()
  })

  it('does not ask Nasdaq during the regular session', async () => {
    vi.useFakeTimers({
      toFake: ['Date', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'],
    })
    vi.setSystemTime(new Date('2026-12-08T11:00:00-05:00'))
    await mountQuotes(['us:AAPL'])
    expect(nasdaq).not.toHaveBeenCalled()
  })

  it('costs nothing unless the screen asks for extended prices', async () => {
    vi.useFakeTimers({
      toFake: ['Date', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'],
    })
    vi.setSystemTime(new Date('2026-12-08T05:30:00-05:00'))
    nasdaq.mockResolvedValue({ 'us:AAPL': preMarketTrade })
    const data = await mountQuotes(['us:AAPL'], false)
    expect(nasdaq).not.toHaveBeenCalled()
    expect(access.checks).toBe(0)
    expect(data.value['us:AAPL']?.extended).toBeUndefined()
  })

  it('takes the prices off the screen when the permission is revoked', async () => {
    vi.useFakeTimers({
      toFake: ['Date', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'],
    })
    vi.setSystemTime(new Date('2026-12-08T05:30:00-05:00'))
    nasdaq.mockResolvedValue({ 'us:AAPL': preMarketTrade })
    const data = await mountQuotes(['us:AAPL'])
    expect(data.value['us:AAPL']?.extended).toBeDefined()

    access.granted = false
    for (const listener of access.listeners) listener()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(100)
    expect(data.value['us:AAPL']?.extended).toBeUndefined()
  })

  it('does not ask Nasdaq once the regular session opens, even before the minute tick', async () => {
    vi.useFakeTimers({
      toFake: ['Date', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'],
    })
    vi.setSystemTime(new Date('2026-12-08T09:29:40-05:00'))
    nasdaq.mockResolvedValue({ 'us:AAPL': preMarketTrade })
    const data = await mountQuotes(['us:AAPL'])
    expect(nasdaq).toHaveBeenCalledTimes(1)
    // The 30 s poll lands at 09:30:10, before the clock tick at 09:30:40 sees the open.
    await vi.advanceTimersByTimeAsync(35_000)
    expect(nasdaq).toHaveBeenCalledTimes(1)
    // The pre-market trade stays until Yahoo's first regular trade.
    expect(data.value['us:AAPL']?.extended?.session).toBe('盤前')
  })
})

/** A pre-market trade at 05:mm New York time. */
const at = (minute: number, price = 100) => ({
  session: '盤前',
  price,
  time: Date.parse(`2026-12-08T05:${String(minute).padStart(2, '0')}:00-05:00`),
})

describe('keepNewer', () => {
  it('keeps a symbol an answer left out, and the newer trade of each', () => {
    const previous = { 'us:AAPL': at(20), 'us:SPY': at(21) }
    const merged = keepNewer(previous, { 'us:AAPL': at(25, 101), 'us:SPY': at(19) })
    expect(merged).toEqual({ 'us:AAPL': at(25, 101), 'us:SPY': at(21) })
    expect(keepNewer(previous, {})).toEqual(previous)
  })

  it('keeps the earlier object for an unchanged trade', () => {
    const previous = { 'us:AAPL': at(20) }
    expect(keepNewer(previous, { 'us:AAPL': at(20) })['us:AAPL']).toBe(previous['us:AAPL'])
  })
})
