// @vitest-environment happy-dom
import { QueryClient, VueQueryPlugin, focusManager } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent } from 'vue'

import type { Candle } from '@tickside/core/domain/candle'

import type { MarketCalendars } from './calendars'
import { awaitingFirstBar, useCandles } from './candles'

const fetchBars = vi.hoisted(() => vi.fn<() => Promise<object>>(async () => ({})))
vi.mock('@tickside/core/data/sources/yahoo/chart', () => ({ fetchYahooCandles: fetchBars }))
vi.mock('./calendars', () => ({ useMarketCalendars: () => computed(() => none) }))

const none: MarketCalendars = { tse: new Set(), otc: new Set(), fut: new Set(), us: new Set() }
const at = (iso: string) => new Date(`${iso}+08:00`)
const bar = (iso: string): Candle => ({
  time: Date.parse(`${iso}+08:00`) / 1000,
  open: 1,
  high: 1,
  low: 1,
  close: 1,
  volume: 1,
})

describe('awaitingFirstBar', () => {
  it("waits for the night session's first bar in its first minutes (台指期 at 15:02)", () => {
    // Friday 2026-12-11: the day session's bars are there, the night's not yet.
    const dayOnly = { 'fut:WTX&': [bar('2026-12-11T13:45:00')] }
    expect(awaitingFirstBar(dayOnly, ['fut:WTX&'], at('2026-12-11T15:02:10'), none)).toBe(true)
    expect(awaitingFirstBar(undefined, ['fut:WTX&'], at('2026-12-11T15:00:20'), none)).toBe(true)
  })

  it('stops once a bar of this session is in', () => {
    const first = { 'fut:WTX&': [bar('2026-12-11T13:45:00'), bar('2026-12-11T15:01:00')] }
    expect(awaitingFirstBar(first, ['fut:WTX&'], at('2026-12-11T15:02:10'), none)).toBe(false)
  })

  it('gives up after the first minutes, and does nothing before the open or on a holiday', () => {
    const dayOnly = { 'fut:WTX&': [bar('2026-12-11T13:45:00')] }
    // An instrument without trades would otherwise poll fast all session.
    expect(awaitingFirstBar(dayOnly, ['fut:WTX&'], at('2026-12-11T15:05:10'), none)).toBe(false)
    // The pre-open padding: nothing can trade yet.
    expect(awaitingFirstBar(dayOnly, ['fut:WTX&'], at('2026-12-11T14:58:00'), none)).toBe(false)
    const holiday = { ...none, tse: new Set(['2026-12-11']) }
    expect(awaitingFirstBar({}, ['tse:2330'], at('2026-12-11T09:01:30'), holiday)).toBe(false)
  })

  it("asks for every id in a batch: one stock still without today's bar keeps it waiting", () => {
    const bars = {
      'tse:2330': [bar('2026-12-11T09:01:00')],
      'otc:6488': [bar('2026-12-10T13:30:00')],
    }
    const now = at('2026-12-11T09:02:30')
    expect(awaitingFirstBar(bars, ['tse:2330'], now, none)).toBe(false)
    expect(awaitingFirstBar(bars, ['tse:2330', 'otc:6488'], now, none)).toBe(true)
  })
})

describe('useCandles', () => {
  beforeEach(() => {
    fetchBars.mockClear()
    vi.useFakeTimers({ now: at('2026-12-11T13:20:00') })
  })
  afterEach(() => {
    focusManager.setFocused(undefined)
    vi.useRealTimers()
  })

  it('asks once more for what it last got in a session that ended while the page was hidden', async () => {
    // As the app's is: coming back to the page asks for nothing by itself.
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
    })
    const wrapper = mount(
      defineComponent({
        setup() {
          useCandles(['tse:2330'], 'd')
          return () => null
        },
      }),
      { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } },
    )
    await vi.advanceTimersByTimeAsync(30_000)
    focusManager.setFocused(false)
    await vi.advanceTimersByTimeAsync(70 * 60_000)
    expect(fetchBars).toHaveBeenCalledTimes(1)
    focusManager.setFocused(true)
    await vi.advanceTimersByTimeAsync(3 * 60_000)
    expect(fetchBars.mock.calls.length).toBeGreaterThan(1)
    const after = fetchBars.mock.calls.length
    await vi.advanceTimersByTimeAsync(3 * 60 * 60_000)
    expect(fetchBars).toHaveBeenCalledTimes(after)
    wrapper.unmount()
  })
})
