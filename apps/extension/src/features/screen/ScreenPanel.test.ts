// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref, shallowRef, toValue, type MaybeRefOrGetter } from 'vue'

import type { Bars } from '@tickside/core/compute/patterns/bars'
import type { Drawing } from '@tickside/core/compute/patterns/outline'
import { instrumentId } from '@tickside/core/domain/instrument'
import type { UiState } from '@/platform/user-data/ui-state-storage'
import { NO_STAGES, type Screening, type ScreenRow } from '@tickside/core/compute/screening/result'
import type * as ScreenQuery from '@/queries/screen'
import type { FillingVenue, MarketFetchProgress, ScreenWish } from '@/queries/screen'
import type { RowsProgress } from '@/queries/stock-rows'
import type { Quote } from '@tickside/core/domain/quote'
import { loadUiState } from '@/platform/user-data/ui-state-storage'
import { useUi } from '@/stores/ui'
import { useWatchlist } from '@/stores/watchlist'
import { currentToast } from '@/ui/toast/toast'

import { PAGE_MEMORY, type PageMemory } from '@/ui/page/page-memory'

import DrawPad from './DrawPad.vue'
import { DEFAULT_CHOICE } from './screen-choice'
import ScreenPanel from './ScreenPanel.vue'
import { forgetPad } from './use-screening'

const NOTHING: Screening = {
  date: null,
  rows: [],
  closest: false,
  candidates: null,
  total: 0,
  unknown: 0,
  alone: [],
  without: [],
  stages: NO_STAGES,
  industries: [],
}
/** The bars of the stock looked like. */
const bars = shallowRef<Bars | null>(null)
/** What the query answers, and what the panel asks it for. */
const answer = {
  result: shallowRef<Screening>(NOTHING),
  barsOf: (): Bars | null => bars.value,
  patternCounts: shallowRef<ReadonlyMap<string, number> | null>(null),
  fetching: ref<MarketFetchProgress | null>(null),
  days: ref(0),
  daysNeeded: ref(140),
  filling: ref<FillingVenue[]>([]),
  complete: ref(false),
  behind: ref(false),
  awaiting: ref<string | null>(null),
  failed: ref<{ venue: 'tse' | 'otc'; error: Error; none?: boolean; retrying?: boolean }[]>([]),
  exchangeSeconds: ref<number | null>(null),
  offered: ref<('tse' | 'otc')[]>([]),
  fetchFromExchange: vi.fn<() => void>(),
  unadjusted: ref(false),
  awaitingIndustries: ref(false),
  awaitingData: ref(false),
  awaitingSheets: ref<string | null>(null),
  sheets: {
    loading: ref(new Set<string>()),
    failed: ref(new Set<string>()),
    offered: ref(new Set<string>()),
    progress: ref<{ sheet: 'institutional'; saved: number; need: number }[]>([]),
    seconds: ref(0),
    error: ref<unknown>(null),
    agree: vi.fn<() => void>(),
    latestOf: (): string | null => null,
  },
  rows: {
    loading: ref(new Set<string>()),
    failed: ref(new Set<string>()),
    offered: ref(new Set<string>()),
    offeredStocks: ref(0),
    seconds: ref(0),
    missing: ref(0),
    late: ref(0),
    isAllLate: ref(false),
    error: ref<unknown>(null),
    progress: ref<RowsProgress | null>(null),
    agree: vi.fn<() => void>(),
  },
  holderTable: { loading: ref(false), failed: ref(false), error: ref<unknown>(null) },
  awaited: ref<unknown>(null),
  companiesLoading: ref(new Set<string>()),
  companiesFailed: ref(new Set<string>()),
  companiesLatest: ref({ valuation: null, report: null, sales: null }),
  hoursAt: shallowRef<Date | null>(null),
  hoursError: ref<Error | null>(null),
  industriesError: ref<Error | null>(null),
  retry: vi.fn<() => void>(),
}
let asked: () => ScreenWish
vi.mock('@/queries/screen', async (original) => ({
  ...(await original<typeof ScreenQuery>()),
  useScreen: (wish: MaybeRefOrGetter<ScreenWish>) => {
    asked = () => toValue(wish)
    return answer
  },
}))
vi.mock('@/queries/known-names', () => ({
  useKnownNames: () => ({
    nameOf: (id: string) => ({ 'tse:2330': '台積電' })[id],
    directory: { data: ref([]), isPlaceholderData: ref(false), isFetching: ref(false) },
  }),
}))
const quotes = shallowRef<Record<string, Quote>>({})
/** Those whose quotes are asked for. */
let quoted: () => readonly string[]
vi.mock('@/queries/quotes', () => ({
  useQuotes: (ids: MaybeRefOrGetter<readonly string[]>) => {
    quoted = () => toValue(ids)
    // At once, as the real one does.
    quoted()
    return { data: quotes }
  },
}))
vi.mock('@/queries/trading-notices', () => ({
  useTradingFlags: () => ({ flagsOf: computed(() => () => undefined) }),
}))
vi.mock('@/queries/calendars', () => ({
  useMarketCalendars: () => computed(() => ({ tse: new Set() })),
}))

/** Down for forty days and back up, after some of nothing. */
const closes = Array.from({ length: 80 }, (_, i) =>
  i < 40 ? 100 : i < 60 ? 100 - (i - 40) : 80 + (i - 60),
)
const BARS: Bars = {
  date: closes.map((_, i) => `2026-10-${i}`),
  open: Float64Array.from(closes),
  high: Float64Array.from(closes, (close) => close + 0.5),
  low: Float64Array.from(closes, (close) => close - 0.5),
  close: Float64Array.from(closes),
  volume: Float64Array.from(closes, () => 1000),
}
const row = (code: string, over: Partial<ScreenRow> = {}): ScreenRow => ({
  id: instrumentId('tse', code),
  close: 110,
  change: 0.1,
  limit: null,
  volume: 1000,
  turnover: 5e8,
  bars: BARS,
  match: { from: 40, score: 0.874, lines: [], stage: null },
  bonuses: [],
  ...over,
})
const found = (...rows: ScreenRow[]): Screening => ({
  ...NOTHING,
  date: '2026-12-23',
  rows,
  total: 1000,
  alone: [479],
  without: [3],
})

/** The line asked for. */
const drawn = () => {
  const { shape } = asked()
  return shape?.kind === 'drawing' ? shape.points : []
}

let mounted: VueWrapper
/** Of the visit: another with every `show`, the same for what is mounted again after it. */
let memory: PageMemory
const inPage = () => ({
  attachTo: document.body,
  global: { provide: { [PAGE_MEMORY as symbol]: () => memory } },
})
type Stored = Partial<
  Pick<UiState, 'screenShape' | 'screenConditions' | 'screenPeriod' | 'screenView' | 'screenStage'>
>
async function show(state: Stored = {}) {
  const ui = useUi()
  await ui.ready
  ui.set('screenShape', state.screenShape ?? null)
  ui.set('screenConditions', state.screenConditions ?? null)
  ui.set('screenPeriod', state.screenPeriod ?? null)
  ui.set('screenSort', null)
  ui.set('screenStage', state.screenStage ?? null)
  ui.set('screenView', state.screenView ?? null)
  memory = { scroll: 0, state: new Map() }
  const wrapper = mount(ScreenPanel, inPage())
  mounted = wrapper
  await flushPromises()
  const press = async (text: string) => {
    const button = wrapper
      .findAll('button')
      .find((one) => one.text().includes(text) || one.attributes('aria-label') === text)
    if (!button) throw new Error(`no button ${text}`)
    await button.trigger('click')
    await flushPromises()
  }
  const text = () => wrapper.text().replace(/\s+/g, ' ')
  return { wrapper, press, text, ui }
}
/** Presses what an open menu or popover shows, which is not inside the panel. */
async function choose(selector: string) {
  const item = document.querySelector<HTMLElement>(selector)
  if (!item) throw new Error(`nothing to choose: ${selector}`)
  item.click()
  await flushPromises()
}
const openPatterns = async (wrapper: VueWrapper) => {
  await wrapper.get('[aria-label^="要找的型態"]').trigger('keydown', { key: 'Enter' })
  await flushPromises()
}
const ready = (result: Screening) => {
  answer.result.value = result
  answer.days.value = 140
  answer.complete.value = true
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T16:00:00+08:00') })
  quotes.value = {}
  answer.hoursAt.value = null
  answer.result.value = NOTHING
  answer.patternCounts.value = null
  answer.fetching.value = null
  answer.days.value = 0
  answer.filling.value = []
  answer.complete.value = false
  answer.behind.value = false
  answer.awaiting.value = null
  answer.failed.value = []
  answer.exchangeSeconds.value = null
  answer.unadjusted.value = false
  answer.companiesFailed.value = new Set()
  answer.awaitingIndustries.value = false
  bars.value = BARS
  answer.hoursError.value = null
  answer.retry.mockClear()
  answer.fetchFromExchange.mockClear()
})
afterEach(() => {
  mounted.unmount()
  forgetPad()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('選股 finds something at once', () => {
  it('looks for a well-known pattern among stocks that trade, the first time', async () => {
    ready(found(row('2330'), row('1101', { change: null })))
    const { wrapper, text } = await show()
    expect(asked()).toMatchObject({
      market: 'tse',
      period: 'd',
      shape: { kind: 'pattern', id: 'double-bottom' },
      conditions: [{ feature: 'average-volume', slots: { lots: 500, days: 5 } }],
      industries: [],
    })
    expect(text()).toContain('2 檔走勢像 W 底')
    expect(text()).toContain('12/23 收盤')
    const rows = wrapper.findAll('li[role=row]')
    expect(rows[0]!.text().replace(/\s+/g, ' ')).toMatch(/台積電.*像 87.*110.*\+10\.00%.*5億/)
    // A name the list of securities lacks: its code.
    expect(rows[1]!.text()).toContain('1101')
    await rows[0]!.trigger('click')
    expect(wrapper.emitted('open')).toEqual([['tse:2330', 'd', 'double-bottom']])
    // What else they must meet is told in a line, which leads to the page of it.
    const conditions = wrapper.get('[data-conditions]')
    expect(conditions.attributes('aria-label')).toBe('選股條件：上市，成交熱絡')
    await conditions.trigger('click')
    expect(wrapper.emitted('conditions')).toHaveLength(1)
  })

  it('shows how many each pattern has, and looks for the one pressed', async () => {
    ready(found(row('2330')))
    answer.patternCounts.value = new Map([['v-bottom', 41]])
    const { wrapper, ui } = await show()
    await openPatterns(wrapper)
    await choose('[aria-label="V 轉，12/23 有 41 檔"]')
    expect(asked().shape).toEqual({ kind: 'pattern', id: 'v-bottom' })
    expect(ui.state.value.screenShape).toMatchObject({ kind: 'pattern', pattern: 'v-bottom' })
  })
})

describe('what is kept', () => {
  it('has a shape along with the conditions, which are nobody’s without one', async () => {
    ready(found())
    const { press, ui } = await show()
    await press('拿掉「成交熱絡」')
    await ui.flush()
    expect(await loadUiState()).toMatchObject({
      screenConditions: [],
      screenShape: { kind: 'pattern', pattern: 'double-bottom' },
    })
  })
})

const line = (low: number): Drawing => [
  [0, 0.9],
  [0.3, low],
  [0.5, 0.6],
  [0.7, low],
  [1, 0.85],
]

describe('a line of one’s own', () => {
  it('starts from the pattern on screen, and can go by it or by the line', async () => {
    ready(found(row('2330')))
    const { wrapper, press, text } = await show()
    await press('自己畫')
    // Only once it is changed: opening the pad finds nothing else.
    expect(asked().shape).toEqual({ kind: 'pattern', id: 'double-bottom' })
    const pad = wrapper.getComponent(DrawPad)
    expect(pad.props('points')).toHaveLength(5)
    pad.vm.$emit('live', line(0.2))
    await flushPromises()
    expect(drawn()).toEqual(line(0.2))
    pad.vm.$emit('commit', line(0.1))
    await flushPromises()
    expect(drawn()).toEqual(line(0.1))
    expect(text()).toContain('長得像你畫的線')
    await press('照 W 底')
    expect(asked().shape).toEqual({ kind: 'pattern', id: 'double-bottom' })
    expect(text()).toContain('走勢像 W 底')
    await press('清掉重畫')
    // Any shape, not a line that is not there; the pad stays for another.
    expect(asked().shape).toBeNull()
    expect(wrapper.get('[aria-label^="要找的型態"]').text()).toContain('不限型態')
    expect(pad.props('points')).toEqual([])
    expect(text()).toContain('1 檔符合條件')
    await press('上一步')
    expect(asked().shape).toEqual({ kind: 'pattern', id: 'double-bottom' })
    // Another pattern goes on the pad; the line drawn is still there to go back to.
    await press('照我畫的')
    await openPatterns(wrapper)
    await choose('[role=menuitemradio][aria-label^="V 轉"]')
    expect(asked().shape).toEqual({ kind: 'pattern', id: 'v-bottom' })
    expect(pad.props('points')).toHaveLength(3)
    await openPatterns(wrapper)
    await choose('[role=menuitemradio][aria-label^="下降趨勢線"]')
    expect(wrapper.findComponent(DrawPad).exists()).toBe(false)
    await openPatterns(wrapper)
    await choose('[role=menuitemradio]:nth-of-type(2)')
    expect(drawn()).toEqual(line(0.1))
  })

  it('goes back a step at a time, over a pattern picked since', async () => {
    ready(found(row('2330')))
    const { wrapper, press } = await show()
    await press('自己畫')
    wrapper.getComponent(DrawPad).vm.$emit('commit', line(0.1))
    await openPatterns(wrapper)
    await choose('[role=menuitemradio][aria-label^="V 轉"]')
    await press('上一步')
    expect(drawn()).toEqual(line(0.1))
    await press('上一步')
    expect(asked().shape).toEqual({ kind: 'pattern', id: 'double-bottom' })
  })

  it('keeps what a stock’s line is pulled into, though held still before letting go', async () => {
    ready(found(row('2330')))
    const { wrapper, press, text } = await show()
    await press('用台積電最近的走勢再找')
    const pad = wrapper.get('svg[aria-label^="畫型態"]')
    pad.element.setPointerCapture = () => {}
    vi.spyOn(pad.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 356, 152))
    const [x, y] = drawn()[1]!
    const at = { button: 0, pointerId: 1, clientX: 14 + x * 328, clientY: 138 - y * 124 }
    const up = { ...at, clientY: at.clientY - 40 }
    await pad.trigger('pointerdown', at)
    await pad.trigger('pointermove', { ...at, clientY: at.clientY - 20 })
    await pad.trigger('pointermove', up)
    // Longer than the steps are held back for.
    await new Promise((done) => setTimeout(done, 200))
    await pad.trigger('pointerup', up)
    await flushPromises()
    expect(text()).toContain('長得像你畫的線')
    expect(drawn()[1]![1]).toBeCloseTo(y + 40 / 124)
  })

  it('goes back past what changed nothing', async () => {
    ready(found(row('2330')))
    const { wrapper, press } = await show()
    await press('自己畫')
    wrapper.getComponent(DrawPad).vm.$emit('commit', line(0.1))
    for (let i = 0; i < 2; i++) {
      await openPatterns(wrapper)
      await choose('[role=menuitemradio][aria-label^="V 轉"]')
    }
    await press('上一步')
    expect(drawn()).toEqual(line(0.1))
    await press('用台積電最近的走勢再找')
    await press('不找像台積電的了')
    expect(drawn()).toEqual(line(0.1))
    await press('上一步')
    expect(asked().shape).toEqual({ kind: 'pattern', id: 'double-bottom' })
  })

  it('goes on where it was after another page, and leaves no empty pad behind', async () => {
    ready(found(row('2330')))
    const first = await show()
    await first.press('自己畫')
    first.wrapper.getComponent(DrawPad).vm.$emit('commit', line(0.1))
    await flushPromises()
    first.wrapper.unmount()
    mounted = mount(ScreenPanel, inPage())
    await flushPromises()
    expect(mounted.findComponent(DrawPad).exists()).toBe(true)
    await mounted.get('[aria-label="上一步"]').trigger('click')
    expect(asked().shape).toEqual({ kind: 'pattern', id: 'double-bottom' })
    mounted.unmount()

    const { wrapper, press } = await show({
      screenShape: { kind: 'any', pattern: null, points: null, snapped: false, like: null },
    })
    await press('用台積電最近的走勢再找')
    expect(wrapper.findComponent(DrawPad).exists()).toBe(true)
    await press('不找像台積電的了')
    expect(wrapper.findComponent(DrawPad).exists()).toBe(false)
  })

  it('goes by the line let go, not by a step of it still on its way', async () => {
    ready(found(row('2330')))
    const { wrapper, press, text } = await show()
    await press('自己畫')
    await press('清掉重畫')
    const pad = wrapper.getComponent(DrawPad)
    for (const low of [0.5, 0.4, 0.3, 0.2]) pad.vm.$emit('live', line(low))
    pad.vm.$emit('commit', line(0.1))
    // Longer than the steps are held back for.
    await new Promise((done) => setTimeout(done, 200))
    await flushPromises()
    expect(drawn()).toEqual(line(0.1))
    expect(text()).toContain('照 W 底')
  })

  it('looks for others like a stock found, leaving that one out', async () => {
    ready(found(row('2330'), row('1101')))
    const { press, text } = await show()
    await press('用台積電最近的走勢再找')
    expect(asked()).toMatchObject({ except: 'tse:2330', shape: { kind: 'drawing' } })
    const points = drawn()
    // The span it was found over: down, then up again.
    expect(points.length).toBeGreaterThanOrEqual(3)
    expect(Math.min(...points.map(([, y]) => y))).toBeLessThan(points[0]![1])
    expect(text()).toContain('最近的走勢像台積電')
    await press('不找像台積電的了')
    expect(asked()).toMatchObject({ except: null, shape: { kind: 'pattern' } })
    // From a line of one's own it is back to that line.
    mounted.getComponent(DrawPad).vm.$emit('commit', line(0.1))
    await flushPromises()
    const before = drawn()
    await press('用台積電最近的走勢再找')
    expect(drawn()).not.toEqual(before)
    // Also after a stock's page, which takes this one away.
    mounted.unmount()
    mounted = mount(ScreenPanel, inPage())
    await flushPromises()
    await mounted.get('[aria-label="不找像台積電的了"]').trigger('click')
    expect(drawn()).toEqual(before)
  })
})

describe('a stock looked like whose bars are not here', () => {
  it('keeps its line and says why, instead of a span that changes nothing', async () => {
    ready(found(row('2330')))
    const { wrapper, press, text } = await show()
    await press('用台積電最近的走勢再找')
    expect(wrapper.find('[aria-label="看最近多久"]').exists()).toBe(true)
    const before = drawn()
    bars.value = null
    await flushPromises()
    expect(wrapper.find('[aria-label="看最近多久"]').exists()).toBe(false)
    expect(text()).toContain('沿用原本的線')
    expect(drawn()).toEqual(before)
  })
})

describe('when nothing is found', () => {
  it('says which condition to drop and what that gives, and drops it', async () => {
    ready({ ...found(), alone: [479, 6], without: [0, 41] })
    const engulfing = { feature: 'candle-engulfing-up', slots: { within: 1 } }
    const active = { feature: 'average-volume', slots: { lots: 500, days: 5 } }
    const { press, text, ui } = await show({ screenConditions: [active, engulfing] })
    expect(text()).toContain('沒有股票走勢像 W 底，又符合條件')
    await press('拿掉「多頭吞噬」會有 41 檔')
    expect(ui.state.value.screenConditions).toEqual([active])
    currentToast.value!.action!.run()
    await flushPromises()
    expect(ui.state.value.screenConditions).toEqual([active, engulfing])
  })

  it('leaves the keyboard where one can go on', async () => {
    ready({ ...found(), alone: [479], without: [5] })
    const { wrapper, press } = await show()
    await press('拿掉「成交熱絡」會有 5 檔')
    expect(document.activeElement?.hasAttribute('data-conditions')).toBe(true)
    wrapper.get<HTMLElement>('[data-conditions]').element.blur()
    await press('比對放寬')
    expect(document.activeElement?.hasAttribute('data-conditions')).toBe(true)
  })

  it('lists what comes nearest to a line, as not alike, and not before all is in', async () => {
    ready({ ...found(row('2330')), closest: true })
    answer.patternCounts.value = new Map([['v-bottom', 41]])
    const own = { kind: 'drawing' as const, pattern: null, snapped: false, like: null }
    const { wrapper, text } = await show({ screenShape: { ...own, points: line(0.1) } })
    expect(text()).toContain('沒有很像的，最接近的是這 1 檔')
    expect(text()).toContain('台積電')
    expect(text().split('拿掉「成交熱絡」會有 3 檔')).toHaveLength(2)
    expect(text()).not.toMatch(/全部加入|改看|放寬一點再找/)
    answer.complete.value = false
    answer.days.value = 20
    await flushPromises()
    expect(text()).not.toContain('最接近')
    expect(wrapper.findAll('li[role=row]')).toHaveLength(0)
  })

  it('takes no count for final while the last stocks fetched are being put away', async () => {
    ready(found())
    answer.complete.value = false
    answer.fetching.value = { stocks: 1995, total: 1995 }
    const { text } = await show()
    expect(text()).not.toMatch(/沒有股票|資料不足/)
    answer.fetching.value = null
    await flushPromises()
    expect(text()).toContain('沒有股票走勢像 W 底')
  })

  it('takes no count for final while the industry picked is not known', async () => {
    ready(found(row('2330')))
    answer.complete.value = false
    answer.awaitingIndustries.value = true
    const { text } = await show()
    expect(text()).toContain('正在載入產業資料，先列全部產業')
    expect(text()).toContain('目前 1 檔')
  })

  it('does not say so while closes are still coming in', async () => {
    answer.result.value = found()
    answer.days.value = 28
    answer.filling.value = [{ venue: 'tse', progress: { saved: 28, count: 140 } }]
    const { text } = await show()
    expect(text()).toContain('正在從交易所下載，28／140 天')
    expect(text()).not.toMatch(/沒有股票|0 檔/)
    // The last day of many is not yet all of them.
    answer.filling.value = [{ venue: 'tse', progress: { saved: 139, count: 140 } }]
    await flushPromises()
    expect(text()).not.toMatch(/沒有股票|0 檔/)
  })

  it.each([
    ['fails', true, /只有 28／140 天的收盤（連線失敗） · 重試/],
    ['is cut off from the network', false, /目前沒有網路，只有 28／140 天的收盤/],
  ])('takes nothing for final when the download %s halfway', async (_, online, said) => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online)
    answer.failed.value = online ? [{ venue: 'tse', error: new Error('busy') }] : []
    answer.days.value = 28
    answer.result.value = found(row('2330'))
    const { text } = await show()
    expect(text()).toMatch(said)
    expect(text()).toContain('目前 1 檔')
  })
})

describe('the line of conditions', () => {
  const kept: UiState['screenConditions'] = [
    { feature: 'above-ma', slots: { days: 60 } },
    { feature: 'average-volume', slots: { lots: 500, days: 5 } },
  ]
  it('names what is asked for, and says so when nothing is', async () => {
    ready(found(row('2330')))
    const { wrapper, ui } = await show({ screenConditions: kept })
    ui.set('screenIndustries', ['半導體業'])
    await flushPromises()
    const said = () => wrapper.get('[data-conditions]').text().replace(/\s+/g, ' ')
    expect(said()).toContain('上市 · 半導體')
    expect(said()).toContain('在季線之上、成交熱絡')
    ui.set('screenIndustries', ['半導體業', '光電業', '航運業'])
    await flushPromises()
    expect(said()).toContain('上市 · 半導體 +2')
    ui.set('screenIndustries', [])
    ui.set('screenConditions', [])
    await flushPromises()
    expect(said()).toContain('加條件')
  })

  it('has the keyboard again after the page of conditions, but not after a stock’s', async () => {
    ready(found(row('2330')))
    const again = async () => {
      mounted.unmount()
      mounted = mount(ScreenPanel, inPage())
      await flushPromises()
      return document.activeElement?.hasAttribute('data-conditions')
    }
    const { wrapper } = await show()
    await wrapper.get('[data-conditions]').trigger('click')
    expect(await again()).toBe(true)
    await mounted.get('li[role=row]').trigger('click')
    expect(await again()).toBe(false)
  })
})

describe('how closely it is matched', () => {
  it('is said beside the pattern, and not where any shape will do', async () => {
    ready(found(row('2330')))
    const { wrapper, ui } = await show()
    ui.set('screenStrictness', null)
    await flushPromises()
    const trigger = () => wrapper.get('[aria-label^="要找的型態"]')
    expect(trigger().text()).toBe('W 底一般')
    ui.set('screenStrictness', 'loose')
    await flushPromises()
    expect(trigger().text()).toMatch(/寬鬆/)
    expect(trigger().attributes('aria-label')).toBe('要找的型態：W 底，比對寬鬆')
    ui.set('screenStrictness', null)
    ui.set('screenShape', { ...DEFAULT_CHOICE, kind: 'any' })
    await flushPromises()
    expect(trigger().text()).toBe('不限型態')
    ui.set('screenShape', null)
  })
})

describe('the download', () => {
  it('takes minutes of the exchanges only once agreed to', async () => {
    answer.failed.value = [{ venue: 'tse', error: new Error('no Yahoo') }]
    answer.exchangeSeconds.value = 350
    const { press, text } = await show()
    expect(text()).toContain('Yahoo 連不上，可以改從交易所下載，約 6 分鐘')
    expect(answer.fetchFromExchange).not.toHaveBeenCalled()
    await press('再試一次')
    expect(answer.retry).toHaveBeenCalledTimes(1)
    await press('從交易所下載')
    expect(answer.fetchFromExchange).toHaveBeenCalledTimes(1)
  })

  it('asks about many stocks one at a time only once agreed to, and says nothing is found till then', async () => {
    ready(found())
    answer.result.value = { ...answer.result.value, candidates: 430 }
    answer.rows.offered.value = new Set(['brokers'])
    answer.rows.offeredStocks.value = 430
    answer.rows.seconds.value = 180
    const { press, text, ui } = await show()
    ui.set('screenConditions', [{ feature: 'brokers-buy-run', slots: { days: 3 } }])
    await flushPromises()
    expect(text()).toContain('430 檔要一檔一檔查主力，約 3 分鐘')
    expect(text()).not.toContain('沒有股票')
    await press('開始查')
    expect(answer.rows.agree).toHaveBeenCalledTimes(1)
    answer.rows.offered.value = new Set()
    await flushPromises()
    expect(text()).toContain('沒有股票')
    ui.set('screenConditions', null)
  })

  it('does not say that nothing is found while the day of 主力 is not out', async () => {
    ready(found())
    answer.result.value = { ...answer.result.value, candidates: 5, unknown: 7 }
    answer.rows.late.value = 5
    answer.rows.isAllLate.value = true
    const { text, ui } = await show()
    ui.set('screenConditions', [{ feature: 'brokers-buy-run', slots: { days: 3 } }])
    await flushPromises()
    expect(text()).toContain('看不出哪些股票符合條件')
    expect(text()).not.toContain('沒有股票')
    expect(text()).toMatch(/有 5 檔還沒有 \d+\/\d+ 的主力/)
    expect(text()).toContain('另有 2 檔資料不足')
    answer.rows.late.value = 0
    answer.rows.isAllLate.value = false
    ui.set('screenConditions', null)
  })

  it('lists what there is, and names the exchange that is missing', async () => {
    ready(found(row('2330')))
    answer.complete.value = false
    answer.failed.value = [{ venue: 'otc', error: new Error('down'), none: true }]
    const { wrapper, text } = await show()
    expect(wrapper.findAll('li[role=row]')).toHaveLength(1)
    expect(text()).toContain('沒有上櫃的收盤（連線失敗） · 重試')
    expect(text()).not.toContain('Yahoo')
    answer.failed.value = [{ ...answer.failed.value[0]!, retrying: true }]
    await flushPromises()
    expect(text()).toContain('沒有上櫃的收盤（連線失敗） · 重新載入中')
  })

  it('says which exchange the offer is of, where the other is listed', async () => {
    ready(found(row('2330')))
    answer.failed.value = [{ venue: 'otc', error: new Error('no Yahoo'), none: true }]
    answer.exchangeSeconds.value = 325
    answer.offered.value = ['otc']
    const { text, ui } = await show()
    ui.set('twMarket', 'all')
    await flushPromises()
    expect(text()).toContain('Yahoo 沒有上櫃的收盤，可以改從交易所下載')
    expect(text()).not.toContain('沒有上櫃的收盤（')
    ui.set('twMarket', null)
  })

  it('warns that a day without its dividend looks like a fall', async () => {
    ready(found(row('2330')))
    answer.unadjusted.value = true
    answer.filling.value = [{ venue: 'tse', progress: null }]
    const { text } = await show()
    expect(text()).toContain('除權息資料還在下載，結果可能會變')
    answer.filling.value = []
    await flushPromises()
    expect(text()).toContain('除權息資料沒有下載到')
  })

  it('does not hold the answer back for the ex-dividend tables alone', async () => {
    ready(found())
    answer.complete.value = false
    // Nine in ten days have theirs; the closes are all there.
    answer.days.value = 126
    answer.filling.value = [{ venue: 'tse', progress: { saved: 140, count: 140 } }]
    const { text } = await show()
    expect(text()).toContain('沒有股票走勢像 W 底')
    expect(text()).toContain('除權息資料還在下載，結果可能會變')
  })

  it('tells when the hourly bars are of from the day of the prices', async () => {
    ready(found(row('2330')))
    answer.hoursAt.value = new Date('2026-12-23T15:55:00+08:00')
    const { text } = await show({ screenPeriod: '60m' })
    expect(asked().period).toBe('60m')
    expect(text()).toContain('走勢看 60 分 K（15:55 更新），股價和條件看 12/23 收盤')
    answer.result.value = { ...answer.result.value, unknown: 15 }
    await flushPromises()
    expect(text()).toContain('12/23 收盤 · 另有 15 檔資料不足')
  })

  it('keeps the list when an exchange fails, and says so', async () => {
    ready(found(row('2330')))
    answer.failed.value = [{ venue: 'tse', error: new Error('busy') }]
    const { press, text } = await show()
    expect(text()).toContain('台積電')
    await press('上市的收盤沒有更新')
    expect(answer.retry).toHaveBeenCalledTimes(1)
  })
})

describe('the results', () => {
  const many = Array.from({ length: 70 }, (_, i) =>
    row(String(1100 + i), { change: i / 1000, turnover: 1e8 * (70 - i) }),
  )

  it('come in parts, to the last one, and start over with another question', async () => {
    ready(found(...many))
    const { wrapper, press, ui } = await show()
    expect(wrapper.findAll('li[role=row]')).toHaveLength(30)
    await press('顯示第 31–60 檔')
    await press('顯示第 61–70 檔')
    expect(wrapper.findAll('li[role=row]')).toHaveLength(70)
    ui.set('screenSort', 'rise')
    await flushPromises()
    const rows = wrapper.findAll('li[role=row]')
    expect(rows).toHaveLength(30)
    expect(rows[0]!.text()).toContain('1169')
  })

  it('go by one at a time, and the one shown stays when others come in', async () => {
    ready(found(...many.slice(0, 3)))
    const { press, text } = await show()
    await press('大圖，一檔一檔看')
    expect(text()).toContain('1／3')
    // The keyboard is there already, not left on the button of the bar.
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    )
    await flushPromises()
    expect(text()).toContain('1101')
    ready(found(row('2330'), ...many.slice(0, 3)))
    await flushPromises()
    expect(text()).toContain('1101')
    expect(text()).toContain('3／4')
  })

  it('are as far down as they were left on the way back, and from the top for another question', async () => {
    ready(found(...many))
    const { wrapper, press, ui } = await show()
    await press('顯示第 31–60 檔')
    const back = async () => {
      mounted.unmount()
      // Where the app has it go (app/visits.ts), unless the page says otherwise.
      memory.scroll = 1234
      mounted = mount(ScreenPanel, inPage())
      await flushPromises()
      return [mounted.findAll('li[role=row]').length, memory.scroll]
    }
    expect(wrapper.findAll('li[role=row]')).toHaveLength(60)
    expect(await back()).toEqual([60, 1234])
    ui.set('screenConditions', [])
    mounted.unmount()
    ui.set('screenStrictness', 'loose')
    expect(await back()).toEqual([30, 0])
    ui.set('screenStrictness', null)
  })

  it('go into the current group together, and out again', async () => {
    const watchlist = useWatchlist()
    await watchlist.ready
    const before = [...watchlist.activeGroup.value!.items]
    ready(found(...many.slice(0, 40)))
    const { press } = await show()
    await press('全部加入')
    expect(document.body.textContent).toContain('把這 40 檔加入')
    expect(watchlist.activeGroup.value!.items).toEqual(before)
    await choose('[aria-label="全部加入群組"] button:last-child')
    // All that was found, not only the thirty on screen.
    expect(watchlist.activeGroup.value!.items).toHaveLength(before.length + 40)
    currentToast.value!.action!.run()
    await flushPromises()
    expect(watchlist.activeGroup.value!.items).toEqual(before)
  })

  it('go into the group picked, without the watchlist going there', async () => {
    const watchlist = useWatchlist()
    await watchlist.ready
    const active = watchlist.activeGroup.value!
    const other = watchlist.createGroup('候選', { activate: false })
    watchlist.add('tse:1100', other)
    ready(found(...many.slice(0, 5)))
    const { press } = await show()
    await press('全部加入')
    document
      .querySelector('[aria-label="加入哪個群組"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await flushPromises()
    const option = [...document.querySelectorAll('[role=option]')].find((one) =>
      one.textContent.includes('候選'),
    )
    option?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await flushPromises()
    expect(document.body.textContent).toContain('其中 1 檔已經在裡面')
    expect(watchlist.activeGroup.value!.id).toBe(active.id)
    await choose('[aria-label="全部加入群組"] button:last-child')
    const itemsOf = (id: string) => watchlist.groups.value!.find((one) => one.id === id)!.items
    expect(itemsOf(other)).toHaveLength(5)
    expect(itemsOf(active.id)).toEqual(active.items)
  })

  it('say so when the group has no room for them, and add none', async () => {
    const watchlist = useWatchlist()
    await watchlist.ready
    const before = [...watchlist.activeGroup.value!.items]
    ready(found(...Array.from({ length: 205 }, (_, i) => row(String(3000 + i)))))
    const { press } = await show()
    await press('全部加入')
    expect(document.body.textContent).toContain('每個群組最多 200 檔')
    const add = document.querySelector('[aria-label="全部加入群組"] button:last-child')
    expect(add?.hasAttribute('disabled')).toBe(true)
    expect(watchlist.activeGroup.value!.items).toEqual(before)
  })
})

const quote = (over: Partial<Quote> = {}): Quote => ({
  id: instrumentId('tse', '2330'),
  name: '台積電',
  price: 121,
  prevClose: 110,
  open: 112,
  high: 121,
  low: 111,
  volume: 1,
  limitUp: 121,
  limitDown: 99,
  bids: [],
  asks: [],
  time: Date.parse('2026-12-24T10:00:00+08:00'),
  ...over,
})

describe('conditions that only add', () => {
  const surge = { feature: 'volume-surge', slots: { times: 2.5, days: 20 }, bonus: true }
  const above = { feature: 'above-ma', slots: { days: 20 } }

  it('are asked for apart, and are not what is let go of when nothing is found', async () => {
    ready({ ...found(), alone: [479], without: [3] })
    const { press, ui } = await show({ screenConditions: [surge, above] })
    expect(asked().conditions).toEqual([above])
    expect(asked().bonuses).toEqual([{ feature: surge.feature, slots: surge.slots }])
    await press('拿掉「在月線之上」會有 3 檔')
    expect(ui.state.value.screenConditions).toEqual([surge])
  })

  it('set the order also where no shape is looked for', async () => {
    const [first, second] = [row('1101', { turnover: 1 }), row('2330', { turnover: 9 })]
    ready(found(first, second))
    const any = { kind: 'any', pattern: null, points: null, snapped: false, like: null }
    const { wrapper, text } = await show({ screenConditions: [surge], screenShape: any })
    expect(text()).toContain('加分最多')
    expect(wrapper.findAll('li[role=row]')[0]!.text()).toContain('1101')
  })

  it('say of each stock how many it meets and which, and follow what is asked', async () => {
    const doji = { feature: 'candle-doji', slots: { within: 1 }, bonus: true }
    ready(found(row('2330', { bonuses: [true, false] })))
    const { wrapper, text, press, ui } = await show({ screenConditions: [surge, above, doji] })
    const listed = () => wrapper.get('li[role=row]')
    expect(listed().text()).toMatch(/符合 1／2\s*像 87/)
    expect(listed().find('[data-tooltip^="符合"]').attributes('data-tooltip')).toBe(
      '符合的加分條件：爆量\n沒符合的：十字線',
    )
    // The very same row found, under another name.
    ui.set('screenConditions', [surge, above, { ...doji, feature: 'candle-long-up' }])
    await flushPromises()
    expect(listed().find('[data-tooltip^="符合"]').attributes('data-tooltip')).toBe(
      '符合的加分條件：爆量\n沒符合的：長紅',
    )
    await press('大圖，一檔一檔看')
    const items = () => wrapper.findAll('ul[aria-label="加分條件"] li').map((one) => one.text())
    expect(items()).toEqual(['符合爆量', '沒符合長紅'])
    expect(text()).toContain('符合 1／2')
    expect(text()).not.toContain('資料不足')
    // One that cannot be told is not one that is not met.
    ready(found(row('2330', { bonuses: [true, null] })))
    await flushPromises()
    expect(items()).toEqual(['符合爆量', '資料不足長紅'])
    expect(text()).toContain('符合 1／2，1 項資料不足')
    // None is a bonus any more.
    ready(found(row('2330')))
    ui.set('screenConditions', [above])
    await flushPromises()
    expect(text()).not.toContain('符合 ')
  })
})

it('does not take what did not load for no stocks', async () => {
  const growth = { feature: 'eps-growth', slots: { value: 0.2 } }
  ready({ ...found(), without: [0, 0] })
  answer.companiesFailed.value = new Set(['earnings'])
  const { text, press } = await show({
    screenConditions: [growth, { feature: 'above-ma', slots: { days: 20 } }],
  })
  expect(text()).toContain('看不出哪些股票符合條件')
  expect(text()).not.toMatch(/沒有股票|還是沒有/)
  await press('重試')
  expect(answer.retry).toHaveBeenCalledOnce()
  answer.companiesFailed.value = new Set()
  await flushPromises()
  expect(text()).toContain('沒有股票走勢像 W 底')
})

const shapeOf = (pattern: string) => ({
  kind: 'pattern',
  pattern,
  points: null,
  snapped: false,
  like: null,
})
const staging = (wrapper: VueWrapper) => wrapper.find('[role=combobox][aria-label="走到哪個階段"]')

describe('how far along they are', () => {
  const level = [
    { i: 50, price: 112 },
    { i: 79, price: 112 },
  ]
  const stage = { way: 'up', price: 112, line: level, gap: 0.0182, past: 0 } as const
  const match = { from: 40, score: 0.87, lines: [] }
  it('is said of each, and one stage can be asked for', async () => {
    ready({
      ...found(
        row('2330', { match: { ...match, stage } }),
        row('2317', { match: { ...match, stage: { ...stage, gap: -0.01, past: 4 } } }),
      ),
      stages: { ...NO_STAGES, 'near-up': 1, 'past-up': 1 },
    })
    const { wrapper, press, text, ui } = await show()
    const [first, second] = wrapper.findAll('li[role=row]').map((one) => one.text())
    expect(first).toContain('還差 1.8% 突破 112.0')
    expect(first).toContain('像 87')
    expect(second).toContain('突破 112.0 第 4 天')
    expect(asked().stage).toBeNull()
    await staging(wrapper).trigger('keydown', { key: 'Enter' })
    await flushPromises()
    const options = [...document.querySelectorAll('[role=option]')].map((one) =>
      one.textContent.trim(),
    )
    expect(options).toEqual(['全部階段2 檔', '形成中0 檔', '接近突破1 檔', '已突破1 檔'])
    ui.set('screenStage', 'near-up')
    await flushPromises()
    expect(asked().stage).toBe('near-up')
    expect(staging(wrapper).text()).toBe('接近突破')
    expect(text()).toContain('走勢像 W 底，接近突破')
    await press('大圖，一檔一檔看')
    expect(wrapper.get('[aria-label="逐檔看圖"]').text()).toContain('還差 1.8% 突破 112.0')
  })

  it('goes by today’s price beside it, but for one that went ex', async () => {
    vi.setSystemTime(new Date('2026-12-24T10:00:10+08:00'))
    ready(found(row('2330', { match: { ...match, stage } })))
    quotes.value = { 'tse:2330': quote({ price: 113 }) }
    const { wrapper } = await show()
    const said = () => wrapper.get('li[role=row]').text()
    expect(said()).toContain('今天突破 112.0')
    quotes.value = { 'tse:2330': quote({ price: 100 }) }
    await flushPromises()
    expect(said()).toContain('還差 12.0% 突破 112.0')
    // Its previous close stays the last one traded; the limits are 10% of what it opened at.
    const ex = { price: 100, limitUp: 114, limitDown: 93.6 }
    quotes.value = { 'tse:2330': quote(ex) }
    await flushPromises()
    expect(said()).toContain('還差 1.8% 突破 112.0')
    // Nor is it told where a day between is missing.
    quotes.value = { 'tse:2330': quote({ price: 100, prevClose: 104 }) }
    await flushPromises()
    expect(said()).toContain('還差 1.8% 突破 112.0')
  })

  it('is not asked of a shape without stages', async () => {
    ready(found(row('2330')))
    const { wrapper, text } = await show({
      screenShape: shapeOf('v-bottom'),
      screenStage: 'near-up',
    })
    expect(asked().stage).toBeNull()
    expect(staging(wrapper).exists()).toBe(false)
    expect(text()).toContain('1 檔走勢像 V 轉')
    expect(text()).toContain('像 87')
  })

  it('leads on to the other stages when none is at the one asked for', async () => {
    ready({ ...found(), without: [0], stages: { ...NO_STAGES, forming: 2, 'past-down': 6 } })
    const { text, press, ui } = await show({
      screenShape: shapeOf('box'),
      screenStage: 'near-up',
    })
    expect(text()).toContain('沒有「接近突破」的箱型整理，其他階段有 8 檔')
    // The shape is there: neither looser nor another one.
    expect(text()).not.toMatch(/比對放寬|改看/)
    await press('看「已跌破」的 6 檔')
    expect(ui.state.value.screenStage).toBe('past-down')
    expect(asked().stage).toBe('past-down')
  })
})

describe('while the next session runs', () => {
  it('has today’s prices beside what was found by the last closes, and says which is which', async () => {
    vi.setSystemTime(new Date('2026-12-24T10:00:10+08:00'))
    ready(found(row('2330', { change: -0.05 }), row('2317')))
    quotes.value = { 'tse:2330': quote() }
    const { wrapper, text } = await show()
    expect(quoted()).toEqual(['tse:2330', 'tse:2317'])
    const [first, second] = wrapper.findAll('li[role=row]').map((one) => one.text())
    expect(first).toContain('121')
    expect(first).toContain('+10.00%')
    expect(wrapper.find('.bg-limit-up').exists()).toBe(true)
    // One without a trade today stays at its close.
    expect(second).toContain('110')
    expect(second).toContain('12/23 收盤')
    expect(first).not.toContain('收盤')
    expect(text()).toContain('依 12/23 收盤 · 股價是今天的')
    quotes.value = { 'tse:2330': quote({ price: 115.5 }) }
    await flushPromises()
    expect(wrapper.find('li[role=row]').text()).toContain('+5.00%')
  })

  it('takes no quote from the day it was found by for today’s', async () => {
    vi.setSystemTime(new Date('2026-12-24T09:00:10+08:00'))
    ready(found(row('2330')))
    quotes.value = { 'tse:2330': quote({ time: Date.parse('2026-12-23T13:30:00+08:00') }) }
    const { wrapper, text } = await show()
    expect(wrapper.find('li[role=row]').text()).toContain('110')
    // Nor is anything said of prices that are not there.
    expect(text()).not.toContain('股價是')
  })

  it('names the day of prices that are not today’s', async () => {
    // Saturday, and Friday's closes did not come.
    vi.setSystemTime(new Date('2026-12-26T10:00:00+08:00'))
    ready(found(row('2330')))
    quotes.value = { 'tse:2330': quote() }
    expect((await show()).text()).toContain('依 12/23 收盤 · 股價是 12/24 的')
  })

  it('opens large on coming back too', async () => {
    vi.setSystemTime(new Date('2026-12-24T10:00:10+08:00'))
    ready(found(row('2330'), row('2317')))
    quotes.value = { 'tse:2330': quote() }
    const { text } = await show({ screenView: 'chart' })
    expect(quoted()).toEqual(['tse:2330'])
    expect(text()).toContain('121')
  })

  it.each(['2026-12-23T16:00:00+08:00', '2026-12-24T08:40:00+08:00'])(
    'asks for none at %s',
    async (now) => {
      vi.setSystemTime(new Date(now))
      ready(found(row('2330')))
      const { text } = await show()
      expect(quoted()).toEqual([])
      expect(text()).not.toContain('股價是今天的')
    },
  )
})
