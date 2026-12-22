// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { appendAlertLog, type AlertLogEntry } from '@/platform/user-data/alert-log-storage'

import AlertsPage from './AlertsPage.vue'

const NAMES: Record<string, string> = { 'tse:2345': '智邦', 'tse:2330': '改名了' }
// The network: quotes for exactly what is asked.
vi.mock('@/queries/quotes', () => ({
  useQuotes: (ids: MaybeRefOrGetter<readonly InstrumentId[]>) => ({
    data: computed(() =>
      Object.fromEntries(toValue(ids).map((id) => [id, { id, name: NAMES[id] }])),
    ),
  }),
}))
vi.mock('@/queries/extended-quotes', () => ({
  useNasdaqAccess: () => ({ granted: computed(() => true), known: computed(() => true) }),
}))

const entry = (instrumentId: InstrumentId, name: string): AlertLogEntry => ({
  id: instrumentId,
  alertId: 'a',
  instrumentId,
  at: Date.now(),
  name,
  condition: '外資連買 ≥ 3 天',
  detail: '12/22 盤後 · 外資連買 3 天',
})

describe('AlertsPage history', () => {
  beforeEach(() => fakeBrowser.reset())

  it('names what was recorded by its code alone, and leaves recorded names as they were', async () => {
    await appendAlertLog([entry('tse:2345', '2345'), entry('tse:2330', '台積電 2330')], Date.now())
    const wrapper = mount(AlertsPage)
    await flushPromises()
    const names = wrapper
      .findAll('section[aria-labelledby="alerts-recent"] li .font-medium')
      .map((name) => name.text())
    expect(names.toSorted()).toEqual(['台積電 2330', '智邦 2345'])
    wrapper.unmount()
  })
})
