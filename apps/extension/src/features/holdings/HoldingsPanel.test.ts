// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import type { PositionRecord } from '@tickside/core/domain/position'
import { useHoldings } from '@/stores/holdings'

import HoldingsPanel from './HoldingsPanel.vue'

/**
 * 庫存's sums (owner 2026-12-15): no strip of equal cells over the list, but a 合計 row in the
 * list's columns, and the year's account folded at the bottom with the closed positions. Each
 * figure has one place at a given width. The network is faked: no payouts, fixed quotes.
 */
/** Off: the payouts are still loading (no entry for an id). */
const payoutsArrived = ref(true)
vi.mock('@/queries/company-history', () => ({
  useDividendHistories: (ids: { value: InstrumentId[] }) => ({
    byId: computed(() => new Map(payoutsArrived.value ? ids.value.map((id) => [id, []]) : [])),
    retry: vi.fn<() => void>(),
  }),
}))
const quotes = ref<Record<string, unknown>>({})
vi.mock('@/queries/quotes', () => ({
  useQuotes: () => ({ data: quotes, isLoading: ref(false) }),
}))
vi.mock('@/queries/known-names', () => ({ useKnownNames: () => ({ nameOf: () => undefined }) }))

const today = taipeiDate(new Date())
const year = today.slice(0, 4)
const A = 'tse:2330' as InstrumentId
const B = 'tse:2317' as InstrumentId
const C = 'tse:2454' as InstrumentId
const holdings = useHoldings()

const buy = (shares: number, price: number): PositionRecord => ({
  date: `${year}-01-05`,
  side: 'buy',
  shares,
  price,
  fee: 0,
  tax: 0,
})
const quote = (id: InstrumentId, price: number, prevClose: number) => ({
  id,
  name: id,
  price,
  prevClose,
  time: 0,
})

function reset(entries: [InstrumentId, PositionRecord[]][]) {
  for (const holding of holdings.holdings.value ?? []) holdings.removeHolding(holding.id)
  for (const [id, trades] of entries) {
    for (const trade of trades) holdings.addTrade(id, trade, { today, payouts: [] })
  }
}

async function open() {
  const wrapper = mount(HoldingsPanel, { attachTo: document.body })
  await flushPromises()
  return wrapper
}
type Wrapper = Awaited<ReturnType<typeof open>>
const totalRow = (wrapper: Wrapper) =>
  wrapper.findAll('[role="row"]').find((row) => row.find('[role="rowheader"]').exists())
const yearLine = (wrapper: Wrapper) =>
  wrapper.find('section[aria-label="今年的已實現與已結清的部位"] > button')

beforeAll(() => holdings.ready)
beforeEach(() => {
  holdings.setSettings({
    fees: { discount: 0.28, minFee: 20, minFeeOddLot: 1 },
    cashDividends: 'income',
  })
  quotes.value = {}
  payoutsArrived.value = true
})
afterEach(() => (document.body.innerHTML = ''))

describe('HoldingsPanel: 合計', () => {
  it('heads the list with the sums in the rows’ columns, and no strip of cells above', async () => {
    reset([
      [A, [buy(1000, 600)]],
      [B, [buy(2000, 100)]],
    ])
    quotes.value = { [A]: quote(A, 610, 600), [B]: quote(B, 99, 100) }
    const wrapper = await open()
    const row = totalRow(wrapper)!
    const cells = row.findAll('[role="cell"]').map((cell) => cell.text())
    // Unrealized: A 610,000 − 243 − 1,830 − 600,000 = 7,927; B 198,000 − 79 − 594 − 200,000 =
    // −2,673. The day: A +10,000, B −2,000.
    expect(cells[0]).toBe('+5,254+0.66%')
    expect(cells[1]).toBe('+8,000')
    expect(cells[2]).toBe('808,000')
    // The second line names the denominators (one variant per width: CSS shows one).
    expect(row.find('[role="rowheader"]').text()).toContain('市值 808,000 · 成本 800,000')
    expect(wrapper.find('section[aria-label="庫存總計"]').exists()).toBe(false)
    expect(wrapper.find('dl').exists()).toBe(false)
  })

  it('has no 合計 row when no position is priced: zeros would read as a real total', async () => {
    reset([
      [A, [buy(1000, 600)]],
      [B, [buy(2000, 100)]],
    ])
    const wrapper = await open()
    expect(totalRow(wrapper)).toBeUndefined()
    quotes.value = { [A]: quote(A, 610, 600) }
    await flushPromises()
    expect(totalRow(wrapper)).toBeDefined()
  })

  it('has no 合計 row over a single position: it would repeat the row', async () => {
    reset([[A, [buy(1000, 600)]]])
    quotes.value = { [A]: quote(A, 610, 600) }
    const wrapper = await open()
    expect(totalRow(wrapper)).toBeUndefined()
  })
})

describe('HoldingsPanel: the year at the bottom', () => {
  it('puts the year’s realized on the closed line, and the dividends inside it', async () => {
    reset([
      [A, [buy(1000, 600)]],
      [
        C,
        [
          buy(1000, 500),
          { date: `${year}-02-02`, side: 'sell', shares: 1000, price: 550, fee: 0, tax: 0 },
        ],
      ],
    ])
    quotes.value = { [A]: quote(A, 610, 600) }
    const wrapper = await open()
    const line = yearLine(wrapper)
    expect(line.text()).toBe(`已結清 1 檔${year} 已實現 +50,000元`)
    expect(line.attributes('aria-expanded')).toBe('false')
    expect(wrapper.text()).not.toContain('股利')

    await line.trigger('click')
    const section = wrapper.find('section[aria-label="今年的已實現與已結清的部位"]')
    expect(section.find('dl').text()).toBe(`${year} 股利0元預估`)
    expect(section.findAll('li')).toHaveLength(1)
  })

  it('keeps the line for a partial sale with nothing closed', async () => {
    reset([
      [
        A,
        [
          buy(2000, 500),
          { date: `${year}-02-02`, side: 'sell', shares: 1000, price: 550, fee: 0, tax: 0 },
        ],
      ],
    ])
    const wrapper = await open()
    expect(yearLine(wrapper).text()).toBe(`${year} 年已實現 +50,000元`)
  })

  it('does not show the line while payouts load only to take it away when they arrive', async () => {
    reset([[A, [buy(1000, 600)]]])
    payoutsArrived.value = false
    const wrapper = await open()
    expect(yearLine(wrapper).exists()).toBe(false)
    payoutsArrived.value = true
    await flushPromises()
    expect(yearLine(wrapper).exists()).toBe(false)
  })

  it('has no line when there is nothing in the year and nothing closed', async () => {
    reset([[A, [buy(1000, 600)]]])
    const wrapper = await open()
    expect(yearLine(wrapper).exists()).toBe(false)
  })
})
