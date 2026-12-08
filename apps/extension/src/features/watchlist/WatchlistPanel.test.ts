// @vitest-environment happy-dom
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import type { QuoteExtras } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'
import { useSettings } from '@/stores/settings'
import { useWatchlist } from '@/stores/watchlist'

import WatchlistPanel from './WatchlistPanel.vue'

const quote = (id: InstrumentId, name: string, volume: number): Quote => ({
  id,
  name,
  price: 100,
  prevClose: 100,
  open: 100,
  high: 100,
  low: 100,
  volume,
  limitUp: null,
  limitDown: null,
  bids: [],
  asks: [],
  time: Date.now(),
})

const extras = (values: Partial<QuoteExtras>): QuoteExtras => ({
  avgPrice: null,
  inside: null,
  outside: null,
  turnover: null,
  sector: null,
  openInterest: null,
  eps: null,
  pe: null,
  marketCap: null,
  high52: null,
  low52: null,
  prevVolume: null,
  breadth: null,
  orderFlow: null,
  ...values,
})

const IDS: InstrumentId[] = ['tse:2330', 'fut:WTX&']
const quotes = ref<Record<string, Quote>>({
  'tse:2330': quote('tse:2330', '台積電', 36557),
  // Night session: only the night's contracts so far.
  'fut:WTX&': quote('fut:WTX&', '台指期近一', 3030),
})

const fetchExtras = vi.fn<
  (ids: readonly InstrumentId[]) => Promise<Partial<Record<InstrumentId, QuoteExtras>>>
>(async (ids) => {
  const all: Partial<Record<InstrumentId, QuoteExtras>> = {
    'tse:2330': extras({ inside: 8983, outside: 24363, prevVolume: 31143, avgPrice: 2128 }),
    'fut:WTX&': extras({ inside: 1410, outside: 1604, prevVolume: 98886 }),
  }
  return Object.fromEntries(ids.map((id) => [id, all[id]]))
})

vi.mock('@tickside/core/data/sources/yahoo/stock-list', () => ({
  fetchYahooQuoteExtras: (ids: readonly InstrumentId[]) => fetchExtras(ids),
}))
vi.mock('@/queries/quotes', () => ({
  useQuotes: () => ({ data: quotes, isLoading: ref(false), errors: ref({}) }),
}))
vi.mock('@/queries/candles', () => ({ useIntradayCandles: () => ({ data: ref(undefined) }) }))
vi.mock('@/queries/technical', () => ({ useDailyReferences: () => ({ data: ref(undefined) }) }))
vi.mock('@/queries/calendars', () => ({
  useMarketCalendars: () =>
    computed(() => ({ tse: new Set(), otc: new Set(), fut: new Set(), us: new Set() })),
}))

async function setUp(view: string) {
  const settings = useSettings()
  const watchlist = useWatchlist()
  await Promise.all([settings.ready, watchlist.ready])
  settings.set('watchlistView', view)
  const group = watchlist.activeGroup.value!
  for (const id of group.items) watchlist.remove(id)
  for (const id of IDS) watchlist.add(id)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = mount(WatchlistPanel, {
    global: { plugins: [[VueQueryPlugin, { queryClient: client }]] },
  })
  await flushPromises()
  return wrapper
}

const cellsOf = (wrapper: Awaited<ReturnType<typeof setUp>>, name: string) =>
  wrapper
    .get(`li[role="row"][aria-label="${name}"]`)
    .findAll('[role="cell"]')
    .map((cell) => cell.text())

describe('WatchlistPanel 盤中 columns', () => {
  beforeEach(() => {
    fakeBrowser.reset()
    fetchExtras.mockClear()
    // Tuesday 2026-12-08 20:00 Taipei: stocks closed, futures in the night session.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-08T12:00:00Z'))
  })
  afterEach(() => vi.useRealTimers())

  it('does not fetch the statistics while no visible column needs them', async () => {
    const wrapper = await setUp('trend')
    expect(fetchExtras).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('fetches the whole group in one call once the 盤中 view shows', async () => {
    const wrapper = await setUp('intraday')
    expect(fetchExtras).toHaveBeenCalledTimes(1)
    expect([...fetchExtras.mock.calls[0]![0]].toSorted()).toEqual([...IDS].toSorted())

    // 外盤比 73% and 今/昨量 117% for the stock (36,557 of yesterday's 31,143 lots).
    expect(cellsOf(wrapper, '台積電').slice(3)).toEqual(['73%', '117%'])
    // The future's night volume is not set against its day session: no ratio.
    expect(cellsOf(wrapper, '台指期').slice(3)).toEqual(['53%', '—'])
    wrapper.unmount()
  })
})
