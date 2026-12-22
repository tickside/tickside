// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref, toValue, type MaybeRefOrGetter } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import type { DividendPayout } from '@tickside/core/domain/fundamentals'
import type { PositionRecord } from '@tickside/core/domain/position'
import { useHoldings } from '@/stores/holdings'
import { useUi } from '@/stores/ui'

import HoldingsPanel from './HoldingsPanel.vue'

/**
 * 帳務 (owner 2026-12-15): two pages in the section. 庫存 answers "now": no strip of equal cells
 * over the list, but a 合計 row in the list's columns, and nothing of the past. 已實現 answers what
 * a period realized: a 合計 row, a row per position (closed ones too), dividends apart. Each figure
 * has one place at a given width. The network is faked: payouts empty (or failed), fixed quotes.
 */
/** Off: the payouts are still loading (no entry for an id). */
const payoutsArrived = ref(true)
/** Ids whose payouts failed. */
const payoutsFailed = ref<string[]>([])
/** Every id any screen asked payouts for, in order of asking. */
const asked = ref<InstrumentId[][]>([])
vi.mock('@/queries/company-history', () => ({
  useDividendHistories: (ids: MaybeRefOrGetter<InstrumentId[]>) => ({
    byId: computed(() => {
      const list = toValue(ids)
      asked.value.push(list)
      return new Map(
        payoutsArrived.value
          ? list.map((id) => [
              id,
              payoutsFailed.value.includes(id) ? null : (payoutsOf.value[id] ?? []),
            ])
          : [],
      )
    }),
    retry: vi.fn<() => void>(),
  }),
}))
/** Payouts by id; any other id has none. */
const payoutsOf = ref<Record<string, DividendPayout[]>>({})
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
const D = 'tse:2603' as InstrumentId
const E = 'tse:2882' as InstrumentId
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

const mounted: { unmount: () => void }[] = []
async function open() {
  const wrapper = mount(HoldingsPanel, { attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}
type Wrapper = Awaited<ReturnType<typeof open>>
const totalRow = (wrapper: Wrapper) =>
  wrapper.findAll('[role="row"]').find((row) => row.find('[role="rowheader"]').exists())
const tab = (wrapper: Wrapper, name: string) =>
  wrapper.findAll('[role="tab"]').find((t) => t.text().startsWith(name))!
/** reka's tabs switch on mousedown, as a pointer does. */
async function showRealized(wrapper: Wrapper) {
  await tab(wrapper, '已實現').trigger('mousedown', { button: 0, ctrlKey: false })
  // The page is its own chunk.
  await vi.waitFor(() => expect(wrapper.find('[aria-label="期間"]').exists()).toBe(true))
}
const realizedRows = (wrapper: Wrapper) =>
  wrapper.findAll('[aria-label="已實現損益"] > li > button')
const sell = (date: string, shares: number, price: number, fee = 0, tax = 0): PositionRecord => ({
  date,
  side: 'sell',
  shares,
  price,
  fee,
  tax,
})

beforeAll(() => Promise.all([holdings.ready, useUi().ready]))
beforeEach(() => {
  holdings.setSettings({
    fees: { discount: 0.28, minFee: 20, minFeeOddLot: 1 },
    cashDividends: 'income',
  })
  quotes.value = {}
  payoutsArrived.value = true
  payoutsFailed.value = []
  asked.value = []
  payoutsOf.value = {}
  useUi().set('holdingsPage', null)
  useUi().set('realizedPeriod', null)
  useUi().set('positionsSort', null)
  useUi().set('realizedSort', null)
})
afterEach(() => {
  // Unmounted, or a page left open recomputes for the next test's records.
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  document.body.innerHTML = ''
})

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
    // Under their headers: the price column has no total, an empty cell keeps the columns.
    expect(cells).toEqual(['', '+5,254+0.66%', '+8,000', '808,000'])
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

/** The positions' codes top to bottom, the 合計 row as `合計`. */
const order = (wrapper: Wrapper) =>
  wrapper
    .findAll('[role="row"]')
    .filter((row) => !row.find('[role="columnheader"]').exists())
    .map((row) =>
      row.find('[role="rowheader"]').exists() ? '合計' : row.text().match(/\d{4}/)![0],
    )
const header = (wrapper: Wrapper, name: string) => wrapper.find(`button[aria-label^="依${name}"]`)

describe('HoldingsPanel: 庫存 sorts by its headers', () => {
  it('cycles a figure biggest first, smallest first, then back to market value; 合計 stays on top', async () => {
    reset([
      [A, [buy(1000, 600)]],
      [B, [buy(2000, 100)]],
      [C, [buy(1000, 500)]],
    ])
    // Market value A 610,000, C 520,000, B 198,000; unrealized C ≈ +18,000, A +7,927, B −2,673.
    quotes.value = { [A]: quote(A, 610, 600), [B]: quote(B, 99, 100), [C]: quote(C, 520, 500) }
    const wrapper = await open()
    expect(order(wrapper)).toEqual(['合計', '2330', '2454', '2317'])
    await header(wrapper, '未實現').trigger('click')
    expect(order(wrapper)).toEqual(['合計', '2454', '2330', '2317'])
    expect(header(wrapper, '未實現').attributes('aria-label')).toBe('依未實現排序，目前由大到小')
    await header(wrapper, '未實現').trigger('click')
    expect(order(wrapper)).toEqual(['合計', '2317', '2330', '2454'])
    await header(wrapper, '未實現').trigger('click')
    expect(order(wrapper)).toEqual(['合計', '2330', '2454', '2317'])
    expect(useUi().state.value.positionsSort).toBeNull()
  })

  it('sorts by code from the name header, and the next visit finds the order kept', async () => {
    reset([
      [A, [buy(1000, 600)]],
      [B, [buy(2000, 100)]],
      [C, [buy(1000, 500)]],
    ])
    quotes.value = { [A]: quote(A, 610, 600), [B]: quote(B, 99, 100), [C]: quote(C, 520, 500) }
    const wrapper = await open()
    await header(wrapper, '名稱').trigger('click')
    expect(order(wrapper)).toEqual(['合計', '2317', '2330', '2454'])
    expect(useUi().state.value.positionsSort).toEqual({ column: 'code', direction: 'asc' })
    wrapper.unmount()
    expect(order(await open())).toEqual(['合計', '2317', '2330', '2454'])
  })

  it('puts a position without the figure last either way: no quote, or a quote of an earlier day', async () => {
    reset([
      [A, [buy(1000, 600)]],
      [B, [buy(2000, 100)]],
      [C, [buy(1000, 500)]],
      [D, [buy(1000, 250)]],
    ])
    // D's quote is of two days ago: its +100,000 is that day's, shown as — and never today's.
    quotes.value = {
      [A]: quote(A, 610, 600),
      [C]: quote(C, 495, 500),
      [D]: { ...quote(D, 300, 200), time: Date.now() - 2 * 86_400_000 },
    }
    const wrapper = await open()
    // By market value: A 610,000, C 495,000, D 300,000, then B unpriced.
    expect(order(wrapper).slice(1)).toEqual(['2330', '2454', '2603', '2317'])
    // The day's column is named for the quotes' day (今日, or the last trading day's date).
    const day = () => wrapper.findAll('[role="columnheader"]')[3]!.find('button')
    await day().trigger('click')
    expect(order(wrapper).slice(1)).toEqual(['2330', '2454', '2603', '2317'])
    await day().trigger('click')
    expect(order(wrapper).slice(1)).toEqual(['2454', '2330', '2603', '2317'])
  })
})

describe('HoldingsPanel: 庫存 is only now', () => {
  it('has no year line or closed list, and asks payouts only for what it can show', async () => {
    reset([
      [A, [buy(1000, 600)]],
      [C, [buy(1000, 500), sell(`${year}-02-02`, 1000, 550)]],
      // Closed long ago: nothing of 庫存's.
      [B, [{ ...buy(1000, 100), date: '2020-01-06' }, sell('2020-03-02', 1000, 110)]],
    ])
    quotes.value = { [A]: quote(A, 610, 600) }
    const wrapper = await open()
    expect(tab(wrapper, '庫存').text()).toBe('庫存1，持有 1 檔')
    expect(tab(wrapper, '庫存').attributes('aria-selected')).toBe('true')
    expect(wrapper.text()).not.toContain('已結清')
    expect(wrapper.text()).not.toContain('已實現 +')
    expect(new Set(asked.value.flat())).not.toContain(B)
  })
})

describe('HoldingsPanel: 已實現', () => {
  const lastYear = String(Number(year) - 1)

  function seed() {
    reset([
      // Sold half this year (+10,000 on 500,000 of cost, 100 fee and 900 tax), half held.
      [A, [buy(2000, 500), sell(`${year}-02-02`, 1000, 511, 100, 900)]],
      // Closed this year: +50,000.
      [C, [buy(1000, 500), sell(`${year}-03-02`, 1000, 550)]],
      // Closed last year: −2,000.
      [B, [{ ...buy(1000, 100), date: `${lastYear}-02-03` }, sell(`${lastYear}-05-04`, 1000, 98)]],
    ])
  }

  it('answers what this year realized: one 合計 row, then each position, closed ones too', async () => {
    seed()
    const wrapper = await open()
    await showRealized(wrapper)
    const [total, ...holdingRows] = realizedRows(wrapper)
    // 60,000 on 1,000,000 sold; dividends apart (none here), never added in.
    expect(total!.text()).toContain('合計')
    expect(total!.text()).toContain('已實現+60,000報酬率+6.00%')
    expect(total!.text()).toContain('股利0')
    // The most recent first; last year's sale is not this year's.
    expect(holdingRows.map((row) => row.text().includes('2454'))).toEqual([true, false])
    expect(holdingRows[0]!.text()).toContain('結清')
    expect(holdingRows[1]!.text()).toContain('+10,000')
    expect(wrapper.text()).not.toContain('−2,000')
  })

  it('sorts its positions by the headers, the 合計 row first whatever the order', async () => {
    reset([
      [A, [buy(2000, 500), sell(`${year}-02-02`, 1000, 511, 100, 900)]], // +10,000
      [C, [buy(1000, 500), sell(`${year}-03-02`, 1000, 550)]], // +50,000
      [D, [buy(1000, 100), sell(`${year}-04-01`, 1000, 97)]], // −3,000
      [E, [buy(1000, 50)]], // a dividend only: 已實現 —
    ])
    payoutsOf.value = {
      [E]: [
        {
          fiscalYear: lastYear,
          period: 'FY',
          upcoming: false,
          cash: {
            amount: 2,
            exDate: `${year}-01-20`,
            payDate: `${year}-01-20`,
            recoveryDays: null,
            recoveryExpired: false,
          },
          stock: null,
          previousClose: null,
          cashYield: null,
        },
      ],
    }
    const wrapper = await open()
    await showRealized(wrapper)
    const codes = () =>
      realizedRows(wrapper)
        .slice(1)
        .map((row) => row.text().match(/\d{4}/)![0])
    const button = (name: string) => wrapper.find(`button[aria-label^="依${name}"]`)
    expect(realizedRows(wrapper)[0]!.text()).toContain('合計')
    // The most recent first.
    expect(codes()).toEqual(['2603', '2454', '2330', '2882'])
    await button('已實現').trigger('click')
    expect(codes()).toEqual(['2454', '2330', '2603', '2882'])
    await button('已實現').trigger('click')
    expect(codes()).toEqual(['2603', '2330', '2454', '2882'])
    expect(button('已實現').attributes('aria-label')).toBe('依已實現排序，目前由小到大')
    expect(useUi().state.value.realizedSort).toEqual({ column: 'realized', direction: 'asc' })
    // Only 2882 has a dividend; the others keep the list's order after it, both ways.
    await button('股利').trigger('click')
    expect(codes()).toEqual(['2882', '2603', '2454', '2330'])
    await button('名稱').trigger('click')
    expect(codes()).toEqual(['2330', '2454', '2603', '2882'])
    await button('名稱').trigger('click')
    expect(codes()).toEqual(['2882', '2603', '2454', '2330'])
    expect(realizedRows(wrapper)[0]!.text()).toContain('合計')
  })

  it('opens a position to its sales, each with price, cost and return', async () => {
    seed()
    const wrapper = await open()
    await showRealized(wrapper)
    const row = realizedRows(wrapper)[2]!
    expect(row.attributes('aria-expanded')).toBe('false')
    await row.trigger('click')
    expect(row.attributes('aria-expanded')).toBe('true')
    const lines = row.element.parentElement?.querySelectorAll('li') ?? []
    const sale = (lines[0]?.textContent ?? '').replaceAll(/\s+/g, ' ')
    expect(sale).toContain('賣出 1 張 × 511')
    expect(sale).toContain('+10,000')
    expect(sale).toContain('成本 500,000 · 手續費 100 · 稅 900')
    expect(sale).toContain('+2.00%')
    // And on to the holding page.
    const link = lines[lines.length - 1]?.querySelector('button')
    link?.click()
    expect(wrapper.emitted('open')).toEqual([[A]])
  })

  it('opens the 合計 to the sum its figure is', async () => {
    seed()
    const wrapper = await open()
    await showRealized(wrapper)
    await realizedRows(wrapper)[0]!.trigger('click')
    const sum = wrapper.find('[aria-label="合計的算式"]').text().replaceAll(/\s+/g, '')
    // 511,000 + 550,000 sold, less 100 and 900, less 1,000,000 of cost: 60,000.
    expect(sum).toBe('賣出金額1,061,000賣出手續費−100證交稅−900賣出成本（平均成本）−1,000,000')
  })

  it('moves to another year, remembers it, and says when a year has nothing', async () => {
    seed()
    const wrapper = await open()
    await showRealized(wrapper)
    await wrapper.find(`button[aria-pressed][data-tooltip^="${lastYear} 年"]`).trigger('click')
    expect(realizedRows(wrapper)[0]!.text()).toContain('−2,000')
    expect(realizedRows(wrapper)).toHaveLength(2)

    // Back from a holding page (the section is mounted again): the same page and period.
    mounted.splice(mounted.indexOf(wrapper), 1)
    wrapper.unmount()
    const again = await open()
    await vi.waitFor(() => expect(again.find('[aria-label="已實現損益"]').exists()).toBe(true))
    expect(realizedRows(again)[0]!.text()).toContain('−2,000')

    const all = again.findAll('button[aria-pressed]').find((b) => b.text() === '全部')!
    await all.trigger('click')
    expect(realizedRows(again)[0]!.text()).toContain('+58,000')
  })

  it('marks the return as the sales’ alone when a reduction realized something too', async () => {
    // 200,000 for 2,000; 1,000 sold for 110,000 (+10,000, +10 %); the other 1,000 reduced to
    // nothing (−100,000): −90,000 realized, over a sales return of +10 %.
    reset([
      [
        A,
        [
          buy(2000, 100),
          sell(`${year}-02-02`, 1000, 110),
          { date: `${year}-03-02`, side: 'adjust', ratio: 0.0001 },
        ],
      ],
    ])
    const wrapper = await open()
    await showRealized(wrapper)
    const [total, row] = realizedRows(wrapper)
    for (const line of [total!, row!]) {
      expect(line.text()).toContain('−90,000')
      expect(line.text()).toContain('報酬率賣出 +10.00%')
    }
    expect(row!.attributes('data-tooltip')).toContain('賣出的報酬率，不含分割減資')
  })

  it('writes the return bare when the realized gain is the sales’ alone', async () => {
    seed()
    const wrapper = await open()
    await showRealized(wrapper)
    expect(realizedRows(wrapper)[0]!.text()).not.toContain('賣出 +')
  })

  it('puts a cleared date back to the period’s, and flags a start after the end', async () => {
    seed()
    const wrapper = await open()
    await showRealized(wrapper)
    const custom = wrapper.findAll('button[aria-pressed]').find((b) => b.text() === '自訂')!
    await custom.trigger('click')
    const from = wrapper.find<HTMLInputElement>('input[aria-label="開始日"]')
    expect(from.element.value).toBe(`${year}-01-01`)

    await from.setValue('')
    expect(from.element.value).toBe(`${year}-01-01`)
    expect(useUi().state.value.realizedPeriod).toMatch(new RegExp(`^c:${year}-01-01:`))

    await from.setValue(`${Number(year) + 1}-01-01`)
    expect(from.attributes('aria-invalid')).toBe('true')
    expect(wrapper.text()).toContain('開始日晚於結束日')
  })

  it('says which positions the sums leave out', async () => {
    seed()
    payoutsFailed.value = [C]
    const wrapper = await open()
    await showRealized(wrapper)
    expect(wrapper.text()).toContain('合計未含 1 檔')
    expect(realizedRows(wrapper)[0]!.text()).toContain('+10,000')
  })

  it('asks every position’s payouts, closed long ago too, only once it is shown', async () => {
    reset([
      [A, [buy(1000, 600)]],
      [B, [{ ...buy(1000, 100), date: '2020-01-06' }, sell('2020-03-02', 1000, 110)]],
    ])
    const wrapper = await open()
    expect(new Set(asked.value.flat())).not.toContain(B)
    await showRealized(wrapper)
    expect(new Set(asked.value.flat())).toContain(B)
  })
})
