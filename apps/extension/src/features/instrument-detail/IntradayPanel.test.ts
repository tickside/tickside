// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, nextTick, ref, type PropType } from 'vue'

import type { Candle } from '@tickside/core/domain/candle'
import type { Quote } from '@tickside/core/domain/quote'

import IntradayPanel from './IntradayPanel.vue'

// 2026-12-08 09:01 and 09:02 in Taipei (UTC+8).
const T1 = Date.UTC(2026, 11, 8, 1, 1) / 1000
const T2 = Date.UTC(2026, 11, 8, 1, 2) / 1000
const bar = (time: number, close: number): Candle => ({
  time,
  open: close,
  high: close,
  low: close,
  close,
  volume: 100,
})
const bars = ref<Candle[]>([bar(T1, 2150), bar(T2, 2130)])
const at = (date: string, time: string) => Date.parse(`${date}T${time}:00+08:00`) / 1000
const five = (time: number, close: number): Candle => ({ ...bar(time, close), volume: 1 })
/** Bars by period and id, as the mocked `useCandles` serves them. */
const served = ref<Record<string, Record<string, Candle[]>>>({})
/** Each `useCandles` call's period and `enabled` getter, to see which periods are asked. */
const calls: { period: string; enabled: () => boolean }[] = []
/** Whether the panel asked for 5-minute bars. */
const asksFiveMinute = () => calls.find((call) => call.period === '5m')?.enabled()
/** Per-period query state the mock reports; anything unset is a settled success. */
const state = ref<Record<string, { isSuccess?: boolean; isError?: boolean }>>({})

vi.mock('@/queries/candles', async () => {
  const { toValue } = await import('vue')
  return {
    useCandles: (_ids: unknown, period: string, enabled: unknown = true) => {
      calls.push({ period, enabled: () => Boolean(toValue(enabled)) })
      return {
        data: computed(() =>
          toValue(enabled) && !state.value[period]?.isError
            ? (served.value[period] ?? { 'tse:2330': bars.value })
            : undefined,
        ),
        isSuccess: computed(() => state.value[period]?.isSuccess ?? true),
        isFetching: ref(false),
        isError: computed(() => state.value[period]?.isError ?? false),
        error: ref(new Error('[yahoo] network: offline')),
        dataUpdatedAt: ref(0),
        refetch: () => {},
      }
    },
  }
})

// The chart itself (lightweight-charts) is not under test: a stub that can emit the crosshair.
const IntradayChart = defineComponent({
  name: 'IntradayChart',
  props: {
    bars: { type: Array as PropType<Candle[]>, default: () => [] },
    start: Number,
    end: Number,
  },
  emits: ['hover'],
  template: '<div />',
})

const quote: Quote = {
  id: 'tse:2330',
  name: '台積電',
  price: 2130,
  prevClose: 2140,
  open: 2125,
  high: 2150,
  low: 2105,
  volume: 36557,
  limitUp: 2350,
  limitDown: 1930,
  bids: [],
  asks: [],
  time: 0,
}

/** The legend's leaf texts joined with spaces (the template has no whitespace between spans). */
function legendText(wrapper: ReturnType<typeof mount>) {
  return wrapper
    .find('section > div')
    .findAll('span')
    .filter((span) => span.findAll('span').length === 0)
    .map((span) => span.text())
    .join(' ')
}

describe('IntradayPanel legend', () => {
  it('shows the move in points as well as percent, against the previous close', () => {
    const wrapper = mount(IntradayPanel, {
      props: { instrumentId: 'tse:2330', quote },
      global: { stubs: { IntradayChart } },
    })
    // Latest minute: 2130 against 2140.
    expect(legendText(wrapper)).toContain('2,130 −10 −0.47%')
  })

  it('follows the crosshair to the hovered minute', async () => {
    const wrapper = mount(IntradayPanel, {
      props: { instrumentId: 'tse:2330', quote },
      global: { stubs: { IntradayChart } },
    })
    wrapper.findComponent(IntradayChart).vm.$emit('hover', T1)
    await nextTick()
    expect(legendText(wrapper)).toContain('2,150 +10 +0.47%')
  })
})

describe('IntradayPanel in the futures gap', () => {
  // Yahoo WTX& 5-minute bars read on 2026-12-10 (close labels, Taipei): the previous day's close,
  // the night session's last bars, the day session's first and last, and the next night's first.
  const fiveMinute: Candle[] = [
    five(at('2026-12-09', '13:45'), 38633),
    five(at('2026-12-10', '04:55'), 39386),
    five(at('2026-12-10', '05:00'), 39695),
    // No such bar exists (the day opens 08:45); it checks the start bound is exclusive.
    five(at('2026-12-10', '08:45'), 1),
    five(at('2026-12-10', '08:50'), 39559),
    five(at('2026-12-10', '08:55'), 39482),
    five(at('2026-12-10', '13:40'), 38977),
    five(at('2026-12-10', '13:45'), 38930),
    five(at('2026-12-10', '15:05'), 39062),
  ]
  // TAIFEX's day-session fill (services/quotes.ts): last trade 13:44:59, reference 38,624.
  const filled: Quote = {
    ...quote,
    id: 'fut:WTX&',
    name: '台指期近一',
    price: 38930,
    prevClose: 38624,
    time: Date.parse('2026-12-10T13:44:59+08:00'),
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T14:50:00+08:00'))
    state.value = {}
  })
  afterEach(() => vi.useRealTimers())

  function mountGap(minuteBars: Candle[], withQuote: Quote = filled) {
    calls.length = 0
    served.value = { '1m': { 'fut:WTX&': minuteBars }, '5m': { 'fut:WTX&': fiveMinute } }
    return mount(IntradayPanel, {
      props: { instrumentId: 'fut:WTX&', quote: withQuote },
      global: { stubs: { IntradayChart } },
    })
  }

  it('draws the day session just closed from 5-minute bars while the minute bars are empty', () => {
    const wrapper = mountGap([])
    const chart = wrapper.findComponent(IntradayChart)
    expect(chart.props('start')).toBe(at('2026-12-10', '08:45'))
    expect(chart.props('end')).toBe(at('2026-12-10', '13:45'))
    expect(chart.props('bars').map((b) => b.close)).toEqual([39559, 39482, 38977, 38930])
    expect(legendText(wrapper)).toContain('13:45 · 5分')
    expect(legendText(wrapper)).toContain('38,930 +306 +0.79%')
    expect(wrapper.text()).not.toContain('本盤尚無成交')
  })

  it('says the bars could not be fetched when the 5-minute request fails', () => {
    state.value = { '5m': { isError: true } }
    const wrapper = mountGap([])
    expect(wrapper.text()).toContain('無法取得走勢')
    expect(wrapper.text()).not.toContain('本盤尚無成交')
  })

  it('waits for the minute bars before deciding they are empty', () => {
    state.value = { '1m': { isSuccess: false } }
    mountGap([])
    expect(asksFiveMinute()).toBe(false)
  })

  it('does not ask for 5-minute bars for a quote without a trade', () => {
    mountGap([], { ...filled, price: null })
    expect(asksFiveMinute()).toBe(false)
    mountGap([], { ...filled, time: 0 })
    expect(asksFiveMinute()).toBe(false)
  })

  it('does not draw the night session from 5-minute bars just after it opens', () => {
    // 15:00:05 the quote is the night's first trade; the minute bars come a minute or two later.
    vi.setSystemTime(new Date('2026-12-10T15:00:30+08:00'))
    mountGap([], { ...filled, price: 39017, time: Date.parse('2026-12-10T15:00:05+08:00') })
    expect(asksFiveMinute()).toBe(false)
  })

  it('does not ask for 5-minute bars while the minute bars have the session', () => {
    mountGap([bar(at('2026-12-10', '13:45'), 38930)])
    expect(asksFiveMinute()).toBe(false)
  })

  it('leaves a stock without minute bars empty: the gap is a futures one', () => {
    calls.length = 0
    served.value = { '1m': { 'tse:2330': [] }, '5m': { 'tse:2330': fiveMinute } }
    const wrapper = mount(IntradayPanel, {
      props: { instrumentId: 'tse:2330', quote: { ...quote, time: filled.time } },
      global: { stubs: { IntradayChart } },
    })
    expect(calls.find((call) => call.period === '5m')?.enabled()).toBe(false)
    expect(wrapper.text()).toContain('本盤尚無成交')
  })
})
