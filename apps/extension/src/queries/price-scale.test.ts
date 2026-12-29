// @vitest-environment happy-dom
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, ref } from 'vue'

import type { Candle, CandlePeriod } from '@tickside/core/domain/candle'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { PriceAdjustment } from '@tickside/core/domain/market-day'

import { usePriceScale } from './price-scale'

const event = (code: string, date: string, reference: number): PriceAdjustment => ({
  code,
  date,
  before: 100,
  reference,
})
const cash = (exDate: string, amount: number) => ({
  cash: { exDate, amount },
  stock: null,
  previousClose: 100,
})
const source = vi.hoisted(() => ({
  record: null as unknown,
  dividends: vi.fn<(id: string) => Promise<unknown>>(),
  shares: vi.fn<(venue: string) => Promise<unknown>>(),
  refresh: vi.fn<() => Promise<void>>(),
}))
vi.mock('@/platform/market-days-db', () => ({
  marketDaysDb: { adjustments: async () => source.record },
}))
vi.mock('@tickside/core/data/sources/yahoo/fundamentals', () => ({
  fetchYahooDividends: source.dividends,
}))
vi.mock('@tickside/core/services/price-scale', () => ({ fetchShareChanges: source.shares }))
vi.mock('@tickside/core/services/stock-changes', async (original) => ({
  ...(await original<object>()),
  refreshAdjustments: source.refresh,
}))
vi.mock('./calendars', () => ({
  useMarketCalendars: () => ref({ tse: new Set(), otc: new Set(), fut: new Set(), us: new Set() }),
}))

const never = () => new Promise<never>(() => {})
const bars: Candle[] = [
  {
    time: Date.parse('2026-12-18T13:30:00+08:00') / 1000,
    open: 1,
    high: 1,
    low: 1,
    close: 1,
    volume: 1,
  },
]
let wrapper: ReturnType<typeof mount> | undefined
function look(
  first: InstrumentId = 'tse:2330',
  of: CandlePeriod = 'w',
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  const [id, period] = [ref(first), ref(of)]
  let result!: ReturnType<typeof usePriceScale>
  wrapper = mount(
    defineComponent({
      setup() {
        result = usePriceScale(id, { period, bars })
        return () => null
      },
    }),
    {
      global: {
        plugins: [[VueQueryPlugin, { queryClient: client }]],
      },
    },
  )
  return { id, period, result }
}
const soon = async () => {
  await vi.advanceTimersByTimeAsync(100)
  await vi.dynamicImportSettled()
  await vi.advanceTimersByTimeAsync(100)
}

describe('usePriceScale', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-22T18:00:00+08:00') })
    source.record = {
      from: '2025-11-01',
      to: '2026-12-22',
      events: [event('2330', '2026-09-16', 98), event('1101', '2026-07-01', 90)],
    }
    source.dividends.mockReset().mockResolvedValue({ payouts: [cash('2024-06-13', 4)] })
    source.shares.mockReset().mockResolvedValue([event('2330', '2015-01-05', 200)])
    source.refresh.mockReset().mockResolvedValue()
  })
  afterEach(() => {
    wrapper?.unmount()
    vi.useRealTimers()
  })

  it('puts together what the exchange reports and the dividends of the years before', async () => {
    const { result } = look()
    await soon()
    expect(result.data.value).toEqual([
      { date: '2015-01-05', factor: 2 },
      { date: '2024-06-13', factor: 0.96 },
      { date: '2026-09-16', factor: 0.98 },
    ])
    expect(result.state.value).toBe('all')
  })

  it('waits for the dividends, but not for reports that take long', async () => {
    source.dividends.mockImplementation(
      () => new Promise((resolve) => setTimeout(resolve, 1000, { payouts: [] })),
    )
    source.shares.mockImplementation(never)
    source.refresh.mockImplementation(never)
    const { result, period } = look()
    await soon()
    expect(result.data.value).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1000)
    expect(result.data.value).toEqual([{ date: '2026-09-16', factor: 0.98 }])
    expect(result.state.value).toBe('coming')
    // Days take no more than either of those two.
    period.value = 'd'
    await soon()
    expect(result.state.value).toBe('coming')
  })

  it('has all there is to days by the dividends and splits, before the reports', async () => {
    source.refresh.mockImplementation(never)
    const { result } = look('tse:2330', 'd')
    await soon()
    expect(result.state.value).toBe('all')
  })

  it('goes on without what does not come, and says so', async () => {
    source.dividends.mockRejectedValue(new Error('offline'))
    const { result, period } = look()
    await soon()
    expect(result.data.value).toHaveLength(2)
    expect(result.state.value).toBe('missing')
    // The exchange's own reports are all that days take.
    period.value = 'd'
    await soon()
    expect(result.state.value).toBe('all')
  })

  it('says so when the reductions do not come, on a chart that reaches back to them', async () => {
    source.shares.mockRejectedValueOnce(new Error('offline'))
    const { result } = look()
    await soon()
    expect(result.state.value).toBe('missing')
    expect(result.data.value).toHaveLength(2)
    // And asks again by itself.
    await vi.advanceTimersByTimeAsync(6 * 60_000)
    expect(result.state.value).toBe('all')
    expect(result.data.value).toHaveLength(3)
  })

  it('does not pass for complete on days while a split may be missing', async () => {
    source.shares.mockRejectedValue(new Error('offline'))
    source.refresh.mockImplementation(never)
    const { result } = look('tse:0050', 'd')
    await soon()
    expect(result.state.value).toBe('coming')
    wrapper!.unmount()
    source.refresh.mockRejectedValue(new Error('offline'))
    const later = look('tse:0050', 'd')
    await soon()
    expect(later.result.state.value).toBe('missing')
  })

  it('keeps the splits of an exchange for the next of its stocks', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    look('otc:6488', 'w', client)
    await soon()
    wrapper!.unmount()
    await vi.advanceTimersByTimeAsync(60 * 60_000)
    look('otc:6548', 'w', client)
    await soon()
    expect(source.shares).toHaveBeenCalledTimes(1)
  })

  it('never takes the dividends of one stock for those of the next', async () => {
    const { id, result } = look()
    await soon()
    source.dividends.mockImplementation(never)
    id.value = 'tse:1101'
    await soon()
    expect(result.data.value).toBeUndefined()
  })

  it('has nothing to ask for but of a Taiwan stock', async () => {
    for (const id of ['us:NVDA', 'tse:t00', 'fut:WTX&'] as const) {
      const { result } = look(id)
      await soon()
      expect([result.data.value, result.state.value]).toEqual([[], 'all'])
      wrapper!.unmount()
    }
    expect(source.dividends).not.toHaveBeenCalled()
    expect(source.shares).not.toHaveBeenCalled()
    expect(source.refresh).not.toHaveBeenCalled()
  })
})
