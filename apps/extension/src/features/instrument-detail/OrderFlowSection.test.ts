// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'

import type { OrderFlow } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'

import OrderFlowSection from './OrderFlowSection.vue'

const holidays = ref<ReadonlySet<string>>(new Set())
vi.mock('@/queries/calendars', () => ({
  useMarketCalendars: () =>
    computed(() => ({
      tse: holidays.value,
      otc: holidays.value,
      fut: holidays.value,
      us: new Set(),
    })),
}))

/** Taipei wall-clock time on a given date (UTC+8, no DST). */
const taipei = (date: string, time: string) => new Date(`${date}T${time}:00+08:00`)

const flow: OrderFlow = {
  bidOrders: 2545,
  askOrders: 2400,
  bidVolume: 3937,
  askVolume: 3600,
  trades: null,
  tradedVolume: null,
}

/** The scope label beside the heading, with the page's clock at `at`. */
function scopeAt(id: InstrumentId, at: Date, asOf?: Date): string {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(at)
  const wrapper = mount(OrderFlowSection, {
    props: { instrumentId: id, flow, asOf: asOf?.getTime() },
  })
  return wrapper.get('h2 > span:last-child').text()
}

afterEach(() => {
  vi.useRealTimers()
  holidays.value = new Set()
})

describe('OrderFlowSection scope', () => {
  it('counts the session in progress', () => {
    expect(scopeAt('fut:WTX&', taipei('2026-12-08', '10:00'))).toBe('日盤累計')
    expect(scopeAt('fut:WTX&', taipei('2026-12-08', '20:00'))).toBe('夜盤累計')
    expect(scopeAt('tse:t00', taipei('2026-12-08', '10:00'))).toBe('今日累計')
  })

  it('dates a night session by the evening it opened, after it ends', () => {
    const lastTrade = taipei('2026-12-09', '04:59')
    expect(scopeAt('fut:WTX&', taipei('2026-12-09', '06:00'), lastTrade)).toBe('12/8 夜盤全場')
    // Through the weekend after Friday night.
    const friday = taipei('2026-12-12', '04:59')
    expect(scopeAt('fut:WTX&', taipei('2026-12-13', '12:00'), friday)).toBe('12/11 夜盤全場')
  })

  it('names the day session between its close and the night’s pre-open', () => {
    const lastTrade = taipei('2026-12-08', '13:45')
    expect(scopeAt('fut:WTX&', taipei('2026-12-08', '14:30'), lastTrade)).toBe('12/8 日盤全場')
  })

  it('does not call the figures the last session’s once the next one’s pre-open starts', () => {
    const dayClose = taipei('2026-12-08', '13:45')
    expect(scopeAt('fut:WTX&', taipei('2026-12-08', '14:50'), dayClose)).toBe('夜盤開盤前')
    const nightClose = taipei('2026-12-09', '04:59')
    expect(scopeAt('fut:WTX&', taipei('2026-12-09', '08:35'), nightClose)).toBe('日盤開盤前')
  })

  it('reads a weekday holiday as the night on its eve', () => {
    holidays.value = new Set(['2026-12-09'])
    const lastTrade = taipei('2026-12-09', '04:59')
    expect(scopeAt('fut:WTX&', taipei('2026-12-09', '10:00'), lastTrade)).toBe('12/8 夜盤全場')
  })
})
