// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import type { Quote } from '@tickside/core/domain/quote'
import { useAlerts } from '@/stores/alerts'

import AlertEditor from './AlertEditor.vue'

const QUOTE: Quote = {
  id: 'tse:2330',
  name: '台積電',
  price: 2260,
  prevClose: 2315,
  open: 2300,
  high: 2310,
  low: 2255,
  volume: 26667,
  limitUp: 2545,
  limitDown: 2085,
  bids: [],
  asks: [],
  time: 0,
}

// Quotes and the security list come from the network: the editor only needs a fixed quote.
vi.mock('@/queries/quotes', () => ({
  useQuotes: () => ({ data: ref({ 'tse:2330': QUOTE }) }),
}))
vi.mock('@/queries/alert-history', () => ({
  useAlertHistory: () => ({
    daily: ref({}),
    intraday: ref({}),
    institutional: ref({}),
    margin: ref({}),
    loading: ref(false),
  }),
}))
vi.mock('@/queries/directory', () => ({
  useLocalDirectory: () => ({ data: ref([]), isFetching: ref(false), isError: ref(false) }),
  useUsSearch: () => ({ data: ref([]), isFetching: ref(false) }),
}))

async function open(props: { alertId?: string; instrumentId?: 'tse:2330' }) {
  const wrapper = mount(AlertEditor, { props, attachTo: document.body })
  await flushPromises()
  return wrapper
}

describe('AlertEditor', () => {
  it('saves the number typed in the field, and shows it again when editing', async () => {
    fakeBrowser.reset()
    const store = useAlerts()
    await store.ready

    const created = await open({ instrumentId: 'tse:2330' })
    const field = created.get<HTMLInputElement>('input[aria-label="價格 ≥ 的數值"]')
    // Starts one percent above the price, on a valid tick.
    expect(field.element.value).toBe('2285')
    await field.setValue('2500')
    expect(created.text()).toContain('台積電 2330 價格 ≥ 2,500 時通知')
    await created.get('form').trigger('submit')
    expect(store.alerts.value).toHaveLength(1)
    const [alert] = store.alerts.value
    expect(alert!.conditions).toEqual([{ metric: 'price', op: 'gte', value: 2500 }])
    created.unmount()

    const edited = await open({ alertId: alert!.id })
    const again = edited.get<HTMLInputElement>('input[aria-label="價格 ≥ 的數值"]')
    expect(again.element.value).toBe('2500')
    await again.setValue('2600')
    await edited.get('form').trigger('submit')
    expect(store.find(alert!.id)!.conditions).toEqual([{ metric: 'price', op: 'gte', value: 2600 }])
    edited.unmount()
  })

  it('opens another condition with its own number, not the new template default', async () => {
    fakeBrowser.reset()
    const store = useAlerts()
    await store.ready
    const id = store.add({
      target: { kind: 'instruments', ids: ['tse:2330'] },
      conditions: [{ metric: 'change', op: 'lte', value: -0.05 }],
      repeat: 'daily',
      cooldownMinutes: 10,
    })

    const edited = await open({ alertId: id })
    const field = edited.get<HTMLInputElement>('input[aria-label="跌幅 ≥ 的數值"]')
    expect(field.element.value).toBe('5')
    await field.setValue('7.5')
    expect(edited.text()).toContain('跌幅 ≥ 7.5% 時通知，每天最多一次')
    await edited.get('form').trigger('submit')
    expect(store.find(id)!.conditions).toEqual([{ metric: 'change', op: 'lte', value: -0.075 }])
    edited.unmount()
  })
})
