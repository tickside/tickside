// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'

import type { DailyHistory, Series } from '@tickside/core/compute/stock-features/history'
import type { MonthlyRevenue } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'

import StockTags from './StockTags.vue'

const ID: InstrumentId = 'tse:2330'
/** A Tuesday, after the evening's chips. */
const EVENING = new Date('2026-12-22T22:00:00+08:00')

interface Chip {
  id: InstrumentId
  dataset: 'institutional'
  data?: Series<'institutional'>
  failed: boolean
}
const state = (failed = false) => ({ ids: [ID], pending: false, failed })
const now = ref(EVENING)
const histories = ref<Partial<Record<InstrumentId, DailyHistory>>>({})
const priceStates = ref([state()])
const chips = ref<Chip[]>([])
const relativeStates = ref<ReturnType<typeof state>[]>([])
const revenue = {
  data: ref<MonthlyRevenue[]>(),
  isLoading: ref(false),
  isLoadingError: ref(false),
}

vi.mock('@/queries/stock-changes', () => ({
  listingVenueOf: () => 'tse',
  useStockChanges: () => ({
    now,
    calendars: ref({}),
    histories,
    priceStates,
    relatives: ref({}),
    companions: ref({}),
    relativeStates,
    chips,
  }),
}))
vi.mock('@/queries/company-history', () => ({ useMonthlyRevenue: () => revenue }))
vi.mock('@/queries/market-phase', () => ({
  useMarketPhases: () => ref(() => ({ trading: false, label: '收盤' })),
}))

const quote = (price: number): Quote => ({
  id: ID,
  name: '台積電',
  price,
  prevClose: 100,
  open: 100,
  high: price,
  low: 100,
  volume: 1000,
  limitUp: 110,
  limitDown: 90,
  bids: [],
  asks: [],
  time: new Date('2026-12-22T13:30:00+08:00').getTime(),
})
const daysTo = (last: string, n: number) =>
  Array.from({ length: n }, (_, i) =>
    new Date(Date.parse(last) - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10),
  )
/** Usually moves 1% a day, so 5% is out of the ordinary; its highs were higher. */
const reference: DailyHistory = {
  date: daysTo('2026-12-21', 70),
  high: Array.from({ length: 70 }, () => 120),
  low: Array.from({ length: 70 }, () => 80),
  close: Array.from({ length: 70 }, (_, i) => 100 + ((i + 1) % 2)),
  volume: Array.from({ length: 70 }, () => 1000),
  rescales: [],
}
const bought = (date: string): Series<'institutional'> => ({
  date: daysTo(date, 13),
  foreign: [-9, ...Array.from({ length: 12 }, () => 9)],
  trust: Array.from({ length: 13 }, () => 0),
})
const none: Series<'institutional'> = { date: ['2026-12-22'], foreign: [0], trust: [0] }
const chip = (data?: Series<'institutional'>, failed = false): Chip[] => [
  { id: ID, dataset: 'institutional', data, failed },
]

const show = (price = 105) =>
  mount(StockTags, { props: { instrumentId: ID, quote: quote(price) }, attachTo: document.body })
/** The line of tags as read, or `null` when it takes no room. */
const line = (wrapper: ReturnType<typeof show>) =>
  wrapper.find('section').exists() ? wrapper.get('section > div').text() : null

beforeEach(() => {
  vi.useFakeTimers()
  now.value = EVENING
  histories.value = { [ID]: reference }
  priceStates.value = [state()]
  relativeStates.value = []
  chips.value = chip(bought('2026-12-22'))
  revenue.isLoadingError.value = false
})
afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('StockTags', () => {
  it('leads from a tag to what it comes from', async () => {
    const wrapper = show()
    const tags = wrapper.findAll('section > div button')
    expect(tags.map((tag) => tag.text()).slice(0, 2)).toEqual(['大漲', '外資連買'])
    await tags[1]!.trigger('click')
    await tags[0]!.trigger('click')
    expect(wrapper.emitted('show')).toEqual([['institutional'], ['candles']])
  })

  it('takes no room on an ordinary day', () => {
    chips.value = chip(none)
    expect(line(show(100.5))).toBeNull()
  })

  it('waits for the last answer, but not for ever', async () => {
    chips.value = chip()
    const wrapper = show()
    await flushPromises()
    vi.advanceTimersByTime(2900)
    await nextTick()
    expect(line(wrapper)).toBeNull()
    vi.advanceTimersByTime(200)
    await nextTick()
    expect(line(wrapper)).toContain('大漲')
  })

  it('shows all at once when the last answer comes', async () => {
    chips.value = chip()
    const wrapper = show()
    chips.value = chip(bought('2026-12-22'))
    await nextTick()
    expect(line(wrapper)).toMatch(/大漲.*外資連買/)
  })

  it('does not wait for the market, whose word joins behind what is there', async () => {
    relativeStates.value = [{ ...state(), pending: true }]
    const wrapper = show()
    expect(line(wrapper)).toBe('外資連買')
    // It could not be compared after all, so the move is told against the stock's own past.
    relativeStates.value = [state()]
    await nextTick()
    expect(line(wrapper)).toMatch(/^外資連買\s*大漲$/)
  })

  it('says it is still checking rather than nothing, when a part takes long', async () => {
    histories.value = {}
    priceStates.value = [{ ...state(), pending: true }]
    chips.value = chip(none)
    const wrapper = show()
    vi.advanceTimersByTime(3100)
    await nextTick()
    expect(wrapper.text()).toBe('檢查中…')
    priceStates.value = [state()]
    histories.value = { [ID]: reference }
    await nextTick()
    expect(line(wrapper)).toBe('大漲')
  })

  it('gives a tag its place back when the price wavers', async () => {
    const wrapper = show(105)
    expect(line(wrapper)).toMatch(/^大漲\s*外資連買$/)
    await wrapper.setProps({ quote: quote(100.5) })
    expect(line(wrapper)).toBe('外資連買')
    await wrapper.setProps({ quote: quote(105) })
    expect(line(wrapper)).toMatch(/^大漲\s*外資連買$/)
  })

  it('does not pass off a failure as an ordinary day', async () => {
    histories.value = {}
    priceStates.value = [state(true)]
    chips.value = chip(undefined, true)
    const wrapper = show()
    expect(line(wrapper)).toContain('標籤可能不完整')
    await wrapper.get('button').trigger('click')
    expect(wrapper.text()).toContain('價格的歷史沒讀到')
    expect(wrapper.text()).toContain('法人或融資沒讀到')
  })

  it('marks what it has as incomplete when a part failed', () => {
    const mark = '[aria-label="有些資料沒讀到"]'
    expect(show().find(mark).exists()).toBe(false)
    revenue.isLoadingError.value = true
    const wrapper = show()
    expect(line(wrapper)).toContain('大漲')
    expect(wrapper.find(mark).exists()).toBe(true)
  })

  it('keeps a tag and its focus while the price moves', async () => {
    const wrapper = show(105)
    const tag = wrapper.get<HTMLButtonElement>('section > div button').element
    tag.focus()
    await wrapper.setProps({ quote: quote(105.5) })
    expect(wrapper.get('section > div button').element).toBe(tag)
    expect(document.activeElement).toBe(tag)
  })

  it('keeps the day and the figures off the tags, and gives them when opened', async () => {
    now.value = new Date('2026-12-23T08:00:00+08:00')
    chips.value = chip(bought('2026-12-21'))
    const wrapper = show()
    expect(line(wrapper)).toMatch(/^大漲\s*外資連買$/)
    await wrapper.get('[aria-label^="看全部"]').trigger('click')
    expect(wrapper.text()).toMatch(/12\/22\s*漲 5\.00%/)
    expect(wrapper.text()).toMatch(/12\/21\s*外資連買 12 天\s*這段期間共買超 108 張/)
  })
})
