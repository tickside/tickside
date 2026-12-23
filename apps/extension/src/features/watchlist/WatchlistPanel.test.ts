// @vitest-environment happy-dom
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import type { QuoteExtras } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'
import { aliasesFor } from '@/domain/work-alias'
import { useSettings } from '@/stores/settings'
import { useUi } from '@/stores/ui'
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
  useQuotes: () => ({
    data: quotes,
    isLoading: ref(false),
    awaiting: ref(false),
    errors: ref({}),
  }),
}))
const access = vi.hoisted(() => ({ granted: false }))
const requestHostAccess = vi.hoisted(() => vi.fn<() => Promise<boolean>>())
vi.mock('@/platform/permissions', () => ({
  NASDAQ_ORIGINS: ['https://api.nasdaq.com/*'],
  hasHostAccess: async () => access.granted,
  requestHostAccess,
  onPermissionsChanged: () => () => {},
}))
/** Whether the panel last asked for intraday candles (the sparklines' data). */
const intraday = vi.hoisted(() => ({ enabled: (): boolean => false }))
vi.mock('@/queries/candles', () => ({
  useIntradayCandles: (_ids: unknown, enabled: () => boolean) => {
    intraday.enabled = enabled
    return { data: ref(undefined) }
  },
}))
vi.mock('@/queries/technical', () => ({ useDailyReferences: () => ({ data: ref(undefined) }) }))
// The changes above the rows: what they fetch is the query's own test.
const changesOf = vi.hoisted(() => vi.fn<(ids: () => readonly string[]) => void>())
vi.mock('@/queries/stock-changes', () => ({
  listingVenueOf: () => null,
  useStockChanges: (ids: () => readonly string[]) => {
    changesOf(ids)
    return {
      now: ref(new Date('2026-12-22T18:00:00+08:00')),
      calendars: ref({ tse: new Set(), otc: new Set(), fut: new Set(), us: new Set() }),
      histories: ref({}),
      priceStates: ref([]),
      relatives: ref({}),
      companions: ref({}),
      relativeStates: ref([]),
      chips: ref([
        {
          id: 'tse:2330',
          dataset: 'institutional',
          data: {
            date: ['12-15', '12-16', '12-17', '12-18', '12-21', '12-22'].map((d) => `2026-${d}`),
            foreign: [5, 6, 4, 7, 5, -6],
            trust: [0, 0, 0, 0, 0, 0],
          },
          failed: false,
        },
      ]),
    }
  },
}))
vi.mock('@/queries/calendars', () => ({
  useMarketCalendars: () =>
    computed(() => ({ tse: new Set(), otc: new Set(), fut: new Set(), us: new Set() })),
}))

async function setUp(view: string, ids: readonly InstrumentId[] = IDS) {
  const settings = useSettings()
  const watchlist = useWatchlist()
  await Promise.all([settings.ready, watchlist.ready])
  settings.set('watchlistView', view)
  const group = watchlist.activeGroup.value!
  for (const id of group.items) watchlist.remove(id)
  for (const id of ids) watchlist.add(id)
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

describe('WatchlistPanel US extended hours', () => {
  // Tuesday 2026-12-08 07:00 in New York: 盤前. NVDA closed Monday at 180 and trades at 181.80.
  const NVDA: InstrumentId = 'us:NVDA'
  beforeEach(() => {
    fakeBrowser.reset()
    access.granted = false
    // The UI store outlives a test: a dismissal in one would hide the offer in the next.
    useUi().set('nasdaqPromptDismissed', false)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-08T12:00:00Z'))
    quotes.value['us:NVDA'] = {
      ...quote(NVDA, '輝達', 1),
      price: 180,
      prevClose: 175,
      time: Date.UTC(2026, 11, 7, 21, 0),
      extended: { session: '盤前', price: 181.8, change: 1.8, time: Date.UTC(2026, 11, 8, 11, 58) },
    }
  })
  afterEach(() => {
    vi.useRealTimers()
    delete quotes.value['us:NVDA']
  })

  it('puts the extended trade on the code line, named by the session it fell in', async () => {
    const wrapper = await setUp('trend', [NVDA])
    const name = wrapper.get('li[role="row"][aria-label="輝達"] [role="cell"]').text()
    // The trade's session stands in for the market status (未開盤 at this hour).
    expect(name).toContain('盤前')
    expect(name).not.toContain('未開盤')
    // The move is from the close on screen (180), not the previous close.
    expect(name).toContain('181.80')
    expect(name).toContain('+1.00%')
    wrapper.unmount()
  })

  it('names the session of the trade, not the market’s state now', async () => {
    // Saturday 2026-12-12: the market is shut, the last trade was Friday's post-market.
    vi.setSystemTime(new Date('2026-12-12T12:00:00Z'))
    quotes.value['us:NVDA'] = {
      ...quotes.value['us:NVDA']!,
      time: Date.UTC(2026, 11, 11, 21, 0),
      extended: { session: '盤後', price: 181.8, change: 1.8, time: Date.UTC(2026, 11, 12, 0, 58) },
    }
    const wrapper = await setUp('trend', [NVDA])
    const name = wrapper.get('li[role="row"][aria-label="輝達"] [role="cell"]').text()
    expect(name).toContain('盤後')
    expect(name).not.toContain('休市')
    wrapper.unmount()
  })

  it('asks for the permission straight from the click and says so when declined', async () => {
    const { promise, resolve: answer } = Promise.withResolvers<boolean>()
    requestHostAccess.mockReturnValue(promise)
    const wrapper = await setUp('trend', [NVDA])
    const prompt = wrapper.get('section[aria-label="美股盤前、盤後與夜間的價格"]')
    void prompt
      .findAll('button')
      .find((b) => b.text() === '允許')!
      .trigger('click')
    // Before anything is awaited: the browser grants the prompt only within the click.
    expect(requestHostAccess).toHaveBeenCalledTimes(1)
    answer(false)
    await flushPromises()
    expect(prompt.text()).toContain('沒有取得授權')
    wrapper.unmount()
  })

  it('offers the Nasdaq permission under a group with US securities until turned down', async () => {
    const wrapper = await setUp('trend', [NVDA])
    const prompt = () => wrapper.find('section[aria-label="美股盤前、盤後與夜間的價格"]')
    expect(prompt().exists()).toBe(true)
    await prompt()
      .findAll('button')
      .find((b) => b.text() === '不再提示')!
      .trigger('click')
    expect(prompt().exists()).toBe(false)
    expect(useUi().state.value.nasdaqPromptDismissed).toBe(true)
    wrapper.unmount()
  })

  it('does not offer it once granted, or without US securities', async () => {
    access.granted = true
    const granted = await setUp('trend', [NVDA])
    expect(granted.find('section[aria-label="美股盤前、盤後與夜間的價格"]').exists()).toBe(false)
    granted.unmount()

    access.granted = false
    const taiwan = await setUp('trend')
    expect(taiwan.find('section[aria-label="美股盤前、盤後與夜間的價格"]').exists()).toBe(false)
    taiwan.unmount()
  })
})

const focused = () => document.activeElement?.getAttribute('data-id')

describe('WatchlistPanel: moving rows from the keyboard', () => {
  // Chrome blurs a node Vue moves (insertBefore removes it first); happy-dom keeps the focus.
  // Without this, focus would follow a moved row for free.
  const insertBefore = Object.getOwnPropertyDescriptor(Node.prototype, 'insertBefore')!
  const original: unknown = insertBefore.value
  beforeEach(() => {
    fakeBrowser.reset()
    Object.defineProperty(Node.prototype, 'insertBefore', {
      ...insertBefore,
      value(this: Node, node: Node, child: Node | null): unknown {
        const active = document.activeElement
        if (active instanceof HTMLElement && node.contains(active)) active.blur()
        if (typeof original !== 'function') throw new Error('no insertBefore')
        return Reflect.apply(original, this, [node, child])
      },
    })
  })
  afterEach(() => {
    Object.defineProperty(Node.prototype, 'insertBefore', insertBefore)
    document.body.innerHTML = ''
  })

  const ORDER: InstrumentId[] = ['tse:2330', 'tse:2317', 'tse:2454']
  async function mountRows() {
    const watchlist = useWatchlist()
    const settings = useSettings()
    await Promise.all([settings.ready, watchlist.ready])
    const group = watchlist.activeGroup.value!
    for (const id of group.items) watchlist.remove(id)
    for (const id of ORDER) watchlist.add(id)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const wrapper = mount(WatchlistPanel, {
      attachTo: document.body,
      global: { plugins: [[VueQueryPlugin, { queryClient: client }]] },
    })
    await flushPromises()
    const rowOf = (id: InstrumentId) => wrapper.get(`li[data-id="${id}"]`)
    const press = async (id: InstrumentId, key: string, init: KeyboardEventInit = {}) => {
      const row = rowOf(id).element
      if (row instanceof HTMLElement) row.focus()
      row.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }))
      await flushPromises()
    }
    const items = () => watchlist.activeGroup.value!.items
    return { wrapper, watchlist, press, items }
  }

  it('Alt+↓ moves the focused row one step, focus going with it; ↓ alone only moves focus', async () => {
    const { wrapper, press, items } = await mountRows()
    await press('tse:2330', 'ArrowDown', { altKey: true })
    expect(items()).toEqual(['tse:2317', 'tse:2330', 'tse:2454'])
    expect(focused()).toBe('tse:2330')
    await press('tse:2330', 'ArrowDown')
    expect(items()).toEqual(['tse:2317', 'tse:2330', 'tse:2454'])
    expect(focused()).toBe('tse:2454')
    wrapper.unmount()
  })

  it('Alt+Home and Alt+End move the row to either end', async () => {
    const { wrapper, press, items } = await mountRows()
    await press('tse:2454', 'Home', { altKey: true })
    expect(items()).toEqual(['tse:2454', 'tse:2330', 'tse:2317'])
    expect(focused()).toBe('tse:2454')
    await press('tse:2454', 'End', { altKey: true })
    expect(items()).toEqual(['tse:2330', 'tse:2317', 'tse:2454'])
    wrapper.unmount()
  })

  it('does not move rows while a header sort orders them', async () => {
    const { wrapper, watchlist, press, items } = await mountRows()
    watchlist.setSort({ column: 'change', direction: 'desc' })
    await flushPromises()
    await press('tse:2330', 'ArrowDown', { altKey: true })
    expect(items()).toEqual(ORDER)
    wrapper.unmount()
  })
})

const headers = (wrapper: Awaited<ReturnType<typeof setUp>>) =>
  wrapper.findAll('[role="columnheader"]').map((header) => header.text())

// The terminal drawing is a lazy chunk: wait for it to load and render.
async function settle() {
  await flushPromises()
  await vi.dynamicImportSettled()
  await flushPromises()
}

describe('WatchlistPanel in work mode', () => {
  beforeEach(() => {
    fakeBrowser.reset()
    // The stores outlive a test: an earlier one left a header sort on.
    useWatchlist().setSort(null)
  })
  afterEach(() => {
    const settings = useSettings()
    settings.set('workMode', false)
    settings.set('workAlias', true)
  })

  it('draws the same columns as terminal text, and keeps fetching what they need', async () => {
    const wrapper = await setUp('trend')
    useSettings().set('workMode', true)
    await settle()
    expect(headers(wrapper)).toEqual(['NAME', 'TREND', 'VALUE', 'DELTA'])
    expect(intraday.enabled()).toBe(true)
    wrapper.unmount()
  })

  it('names rows by their aliases; the real name is only in the hover state', async () => {
    const wrapper = await setUp('trend')
    useSettings().set('workMode', true)
    await settle()
    const aliases = aliasesFor(IDS)
    const row = wrapper.find('li[role="row"]')
    expect(row.attributes('aria-label')).toBe(aliases.get('tse:2330'))
    const [shown, hovered] = row.findAll('[role="cell"]:first-child > span')
    expect(shown!.text()).toBe(aliases.get('tse:2330'))
    expect(shown!.classes()).toContain('group-hover:hidden')
    expect(hovered!.text()).toContain('台積電')
    expect(hovered!.classes()).toContain('hidden')
    wrapper.unmount()
  })

  it('reorders rows from the keyboard, and says which column sorts them', async () => {
    const wrapper = await setUp('trend')
    useSettings().set('workMode', true)
    await settle()
    const watchlist = useWatchlist()
    const row = wrapper.find('li[data-id="tse:2330"]')
    await row.trigger('keydown', { key: 'ArrowDown', altKey: true })
    expect(watchlist.activeGroup.value?.items).toEqual(['fut:WTX&', 'tse:2330'])

    watchlist.setSort({ column: 'change', direction: 'desc' })
    await flushPromises()
    const sorted = wrapper.findAll('[role="columnheader"]').map((h) => h.attributes('aria-sort'))
    expect(sorted).toEqual([undefined, undefined, undefined, 'descending'])
    // While sorted, the order is the sort's: the key does not move the row.
    await wrapper
      .find('li[data-id="tse:2330"]')
      .trigger('keydown', { key: 'ArrowUp', altKey: true })
    expect(watchlist.activeGroup.value?.items).toEqual(['fut:WTX&', 'tse:2330'])
    wrapper.unmount()
  })

  it('shows the real names when the user keeps them', async () => {
    const wrapper = await setUp('trend')
    const settings = useSettings()
    settings.set('workAlias', false)
    settings.set('workMode', true)
    await settle()
    const row = wrapper.find('li[role="row"]')
    expect(row.attributes('aria-label')).toBe('台積電')
    expect(row.text()).not.toContain(aliasesFor(IDS).get('tse:2330'))
    wrapper.unmount()
  })
})

const changesLine = (wrapper: Awaited<ReturnType<typeof setUp>>) =>
  wrapper.find('section[aria-label="今日焦點"]')

describe('WatchlistPanel changes line', () => {
  beforeEach(() => {
    fakeBrowser.reset()
    changesOf.mockClear()
    useSettings().set('watchlistChanges', true)
  })

  it('says what happened without a click, and opens each change where it can be seen', async () => {
    const wrapper = await setUp('trend')
    await settle()
    expect(changesLine(wrapper).text()).toContain('今日焦點 1 檔')
    expect(changesLine(wrapper).text()).toContain('台積電 外資轉賣超')

    await changesLine(wrapper).get('button').trigger('click')
    await changesLine(wrapper)
      .findAll('button')
      .find((b) => b.text().startsWith('外資轉賣超'))!
      .trigger('click')
    expect(wrapper.emitted('open')).toEqual([['tse:2330']])
    expect(useUi().state.value.detailLayout?.stock).toMatchObject({
      upper: 'chips',
      subs: { chips: 'institutional' },
    })
    wrapper.unmount()
  })

  it('is gone when turned off, with nothing asked for', async () => {
    useSettings().set('watchlistChanges', false)
    const wrapper = await setUp('trend')
    await settle()
    expect(changesLine(wrapper).exists()).toBe(false)
    expect(changesOf).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
