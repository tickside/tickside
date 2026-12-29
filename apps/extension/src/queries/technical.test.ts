// @vitest-environment happy-dom
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, ref } from 'vue'

import type { Candle } from '@tickside/core/domain/candle'
import type { InstrumentId } from '@tickside/core/domain/instrument'

import { useDailyReferences } from './technical'

const source = vi.hoisted(() => ({
  events: [] as { code: string; date: string; before: number; reference: number }[],
  candles: vi.fn<(ids: string[]) => Promise<unknown>>(),
  refresh: vi.fn<() => Promise<void>>(),
}))
vi.mock('@tickside/core/data/sources/yahoo/chart', () => ({ fetchYahooCandles: source.candles }))
vi.mock('@/platform/market-days-db', () => ({
  marketDaysDb: {
    adjustments: async () => ({ from: '2025-11-01', to: '2026-12-22', events: [...source.events] }),
  },
}))
vi.mock('@tickside/core/services/stock-changes', () => ({ refreshAdjustments: source.refresh }))
vi.mock('./calendars', () => ({
  useMarketCalendars: () => ref({ tse: new Set(), otc: new Set(), fut: new Set(), us: new Set() }),
}))

const LAST = Date.parse('2026-12-22T13:30:00+08:00') / 1000
/** 100 until 2026-12-22, a day that closed at 90. */
const bars: Candle[] = Array.from({ length: 30 }, (_, i) => {
  const close = i === 29 ? 90 : 100
  return { time: LAST - (29 - i) * 86_400, open: close, high: close, low: close, close, volume: 1 }
})
const ex = { code: '2330', date: '2026-12-22', before: 100, reference: 90 }

let wrapper: ReturnType<typeof mount> | undefined
function look(first: InstrumentId[], { adjusted = true, enabled = true } = {}) {
  const ids = ref(first)
  let result!: ReturnType<typeof useDailyReferences>
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  wrapper = mount(
    defineComponent({
      setup() {
        result = useDailyReferences(ids, enabled, { adjusted })
        return () => null
      },
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } },
  )
  return { ids, first: (id: InstrumentId) => result.data.value?.[id]?.recent[0]?.close }
}
const soon = async () => {
  await vi.advanceTimersByTimeAsync(100)
  await vi.dynamicImportSettled()
  await vi.advanceTimersByTimeAsync(100)
}

describe('useDailyReferences', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-22T17:10:00+08:00') })
    source.events = []
    source.refresh.mockReset().mockResolvedValue()
    source.candles
      .mockReset()
      .mockImplementation(async (ids) => Object.fromEntries(ids.map((id) => [id, bars])))
  })
  afterEach(() => {
    wrapper?.unmount()
    vi.useRealTimers()
  })

  it('has an ex-dividend that is reported only in the evening', async () => {
    const page = look(['tse:2330', 'tse:1101'])
    await soon()
    expect(page.first('tse:2330')).toBe(100)
    // Final from 17:30, when the exchange is asked again.
    source.refresh.mockImplementation(async () => {
      source.events = [ex]
    })
    await vi.advanceTimersByTimeAsync(25 * 60_000)
    expect(page.first('tse:2330')).toBe(90)
    expect(page.first('tse:1101')).toBe(100)
  })

  it('asks for the candles once, and again only for other securities', async () => {
    const page = look(['tse:2330'])
    await soon()
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(source.candles.mock.calls.length).toBeLessThanOrEqual(2)
    source.candles.mockClear()
    page.ids.value = ['otc:6488']
    await soon()
    expect(source.candles.mock.calls.every(([ids]) => ids.join() === 'otc:6488')).toBe(true)
    expect(page.first('otc:6488')).toBe(100)
  })

  it('asks the exchanges for nothing when it goes by prices as traded, or is not shown', async () => {
    source.events = [ex]
    const page = look(['tse:2330'], { adjusted: false })
    await soon()
    expect(page.first('tse:2330')).toBe(100)
    wrapper!.unmount()
    look(['tse:2330'], { enabled: false })
    await soon()
    expect(source.refresh).not.toHaveBeenCalled()
    expect(source.candles).toHaveBeenCalledTimes(1)
  })
})
