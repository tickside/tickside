// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, nextTick, ref } from 'vue'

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

vi.mock('@/queries/candles', () => ({
  useCandles: () => ({
    data: computed(() => ({ 'tse:2330': bars.value })),
    isFetching: ref(false),
    isError: ref(false),
    error: ref(null),
    dataUpdatedAt: ref(0),
    refetch: () => {},
  }),
}))

// The chart itself (lightweight-charts) is not under test: a stub that can emit the crosshair.
const IntradayChart = defineComponent({
  name: 'IntradayChart',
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
