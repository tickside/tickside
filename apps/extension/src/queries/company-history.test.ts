// @vitest-environment happy-dom
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'

import type { DividendPayout } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'

import { useDividendHistories } from './company-history'

/** A payout whose fiscal year names the instrument it was fetched for. */
const payoutOf = (id: string): DividendPayout => ({
  fiscalYear: id,
  period: 'FY',
  upcoming: false,
  cash: {
    amount: 1,
    exDate: '2026-07-01',
    payDate: null,
    recoveryDays: null,
    recoveryExpired: false,
  },
  stock: null,
  previousClose: null,
  cashYield: null,
})
const failing = new Set<string>()
const fetched = vi.hoisted(() => ({ calls: [] as string[] }))
vi.mock('@tickside/core/data/sources/yahoo/fundamentals', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchYahooDividends: vi.fn<(id: string) => Promise<{ payouts: DividendPayout[] }>>(async (id) => {
    fetched.calls.push(id)
    if (failing.has(id)) throw new Error('down')
    return { payouts: [payoutOf(id)] }
  }),
}))

const A = 'tse:2330' as InstrumentId
const B = 'tse:2317' as InstrumentId

function setup(initial: InstrumentId[]) {
  const ids = ref<InstrumentId[]>(initial)
  let histories!: ReturnType<typeof useDividendHistories>
  const Host = defineComponent({
    setup() {
      histories = useDividendHistories(ids, '2026-12-15')
      return () => h('div')
    },
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  mount(Host, { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } })
  return { ids, histories: () => histories }
}

describe('useDividendHistories', () => {
  it('never gives one instrument another’s payouts while the list changes', async () => {
    failing.clear()
    const { ids, histories } = setup([A, B])
    await flushPromises()
    expect(histories().byId.value.get(B)?.[0]?.fiscalYear).toBe(B)

    // A drops out: read at once, before the queries catch up with the new list.
    ids.value = [B]
    const now = histories().byId.value
    expect(now.get(B)?.[0]?.fiscalYear ?? B).toBe(B)
    await flushPromises()
    expect(histories().byId.value.get(B)?.[0]?.fiscalYear).toBe(B)
    expect(histories().byId.value.has(A)).toBe(false)
  })

  it('marks a failed instrument and asks again for it only', async () => {
    failing.clear()
    failing.add(B)
    const { histories } = setup([A, B])
    await flushPromises()
    expect(histories().byId.value.get(B)).toBeNull()
    expect(histories().byId.value.get(A)?.[0]?.fiscalYear).toBe(A)

    failing.clear()
    fetched.calls.length = 0
    await histories().retry()
    await flushPromises()
    expect(fetched.calls).toEqual([B])
    expect(histories().byId.value.get(B)?.[0]?.fiscalYear).toBe(B)
  })
})
