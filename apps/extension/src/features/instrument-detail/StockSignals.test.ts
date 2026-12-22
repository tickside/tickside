// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'

import type { ChangeReference, ChipChanges } from '@tickside/core/compute/stock-changes'
import type { MonthlyRevenue } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'

import StockSignals from './StockSignals.vue'

const ID: InstrumentId = 'tse:2330'
/** A Tuesday, after the evening's chips. */
const EVENING = new Date('2026-12-22T22:00:00+08:00')

interface Chip {
  id: InstrumentId
  dataset: 'institutional'
  data?: ChipChanges
  failed: boolean
}
const state = (failed = false) => ({ ids: [ID], pending: false, failed })
const now = ref(EVENING)
const references = ref<Partial<Record<InstrumentId, ChangeReference>>>({})
const priceStates = ref([state()])
const chips = ref<Chip[]>([])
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
    references,
    priceStates,
    relatives: ref({}),
    companions: ref({}),
    relativeStates: ref([]),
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
/** Usually moves 1% a day, so 5% is out of the ordinary. */
const reference: ChangeReference = {
  last: { date: '2026-12-21', high: 101, low: 99, close: 100, volume: 1000 },
  beforeLast: null,
  throughLast: {
    date: '2026-12-21',
    close: 100,
    averages: [],
    extremes: [],
    deviation: 0.01,
    volume: 1000,
  },
  rescales: [],
}
const bought = (date: string): ChipChanges => ({
  date,
  changes: [],
  runs: [{ group: 'foreign', side: 'buy', days: 12, lots: 34_567, whole: false }],
})
const chip = (data?: ChipChanges, failed = false): Chip[] => [
  { id: ID, dataset: 'institutional', data, failed },
]

const show = (price = 105) =>
  mount(StockSignals, { props: { instrumentId: ID, quote: quote(price) }, attachTo: document.body })
/** The line of tags as read, or `null` when it takes no room. */
const line = (wrapper: ReturnType<typeof show>) =>
  wrapper.find('section').exists() ? wrapper.get('section > div').text() : null

beforeEach(() => {
  vi.useFakeTimers()
  now.value = EVENING
  references.value = { [ID]: reference }
  priceStates.value = [state()]
  chips.value = chip(bought('2026-12-22'))
  revenue.isLoadingError.value = false
})
afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('StockSignals', () => {
  it('leads from a tag to what it comes from', async () => {
    const wrapper = show()
    const tags = wrapper.findAll('section > div button')
    expect(tags.map((tag) => tag.text()).slice(0, 2)).toEqual(['大漲', '外資連買 12 天'])
    await tags[1]!.trigger('click')
    await tags[0]!.trigger('click')
    expect(wrapper.emitted('show')).toEqual([['institutional'], ['candles']])
  })

  it('takes no room on an ordinary day', () => {
    chips.value = chip({ date: '2026-12-22', changes: [] })
    expect(line(show(100.5))).toBeNull()
  })

  it('waits for the last answer, but not for ever', async () => {
    chips.value = chip()
    const wrapper = show()
    await flushPromises()
    vi.advanceTimersByTime(7900)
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
    expect(line(wrapper)).toMatch(/大漲.*外資連買 12 天/)
  })

  it('does not pass off a failure as an ordinary day', async () => {
    references.value = {}
    priceStates.value = [state(true)]
    chips.value = chip(undefined, true)
    const wrapper = show()
    expect(line(wrapper)).toContain('還不知道有沒有異常')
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

  it('says which day it speaks of before the next session opens', () => {
    expect(line(show())).not.toContain('12/22')
    now.value = new Date('2026-12-23T08:00:00+08:00')
    expect(line(show())).toMatch(/^12\/22/)
  })

  it('dates the chips of the session before on the tag itself', () => {
    chips.value = chip(bought('2026-12-21'))
    expect(line(show())).toMatch(/大漲.*12\/21 外資連買 12 天/)
  })
})
