// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import type { DividendPayout } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import type { PositionRecord, PositionTrade } from '@tickside/core/domain/position'
import { useHoldings } from '@/stores/holdings'

import { PAGE_MEMORY } from '@/ui/page/page-memory'

import TradeEditor from './TradeEditor.vue'

const ID = 'tse:2330' as InstrumentId
const today = taipeiDate(new Date())

// Network: the payouts (a test decides whether they are in), no quotes, no securities list.
const dividends = {
  data: ref<{ payouts: DividendPayout[] } | undefined>({ payouts: [] }),
  isError: ref(false),
}
vi.mock('@/queries/company-history', () => ({ useDividendHistory: () => dividends }))
// Quotes by id (a test sets the ones it needs), and a two-entry securities list for the picker.
const quotes = ref<Record<string, { price: number | null; prevClose: number; name?: string }>>({})
vi.mock('@/queries/quotes', () => ({ useQuotes: () => ({ data: quotes }) }))
vi.mock('@/queries/known-names', () => ({ useKnownNames: () => ({ nameOf: () => '台積電' }) }))
const OTHER = 'tse:2317' as InstrumentId
vi.mock('@/queries/directory', () => ({
  useLocalDirectory: () => ({
    data: ref([
      { id: 'tse:2330', code: '2330', name: '台積電' },
      { id: 'tse:2317', code: '2317', name: '鴻海' },
    ]),
    isFetching: ref(false),
    isError: ref(false),
  }),
}))

const store = useHoldings()
const buyToday: PositionTrade = {
  date: today,
  side: 'buy',
  shares: 1000,
  price: 600,
  fee: 855,
  tax: 0,
}

function reset(trades: PositionRecord[]) {
  if (store.holdingOf(ID)) store.removeHolding(ID)
  for (const trade of trades) store.addTrade(ID, trade, { today, payouts: [] })
}

async function open(props: Record<string, unknown>) {
  const wrapper = mount(TradeEditor, { props, attachTo: document.body })
  await flushPromises()
  return wrapper
}
const field = (wrapper: Awaited<ReturnType<typeof open>>, name: string) =>
  wrapper.find<HTMLInputElement>(`input[aria-label="${name}"]`)
const footer = (wrapper: Awaited<ReturnType<typeof open>>) => wrapper.find('form > .sticky').text()

beforeAll(() => store.ready)
beforeEach(() => {
  quotes.value = {}
  dividends.data.value = { payouts: [] }
  dividends.isError.value = false
  store.setSettings({
    fees: { discount: 0.28, minFee: 20, minFeeOddLot: 1 },
    cashDividends: 'income',
  })
})
afterEach(() => (document.body.innerHTML = ''))

describe('TradeEditor: defaults', () => {
  it('fills the commission from the fee settings, and the sentence reads it back', async () => {
    reset([])
    const wrapper = await open({ id: ID })
    await field(wrapper, '張數').setValue('2')
    await field(wrapper, '零股股數').setValue('500')
    await field(wrapper, '每股成交價').setValue('600')
    // 1,500,000 × 0.1425% × 0.28 = 598.5 → 598.
    expect(field(wrapper, '手續費').element.value).toBe('598')
    expect(footer(wrapper)).toContain(
      '買進 台積電 2 張 500 股，每股 600，手續費 598 元，共付 1,500,598 元',
    )
  })

  it('starts a sell on a day with a buy as a day trade, at the halved tax', async () => {
    reset([buyToday])
    const wrapper = await open({ id: ID, side: 'sell' })
    await field(wrapper, '張數').setValue('1')
    await field(wrapper, '每股成交價').setValue('610')
    const dayTrade = wrapper.find<HTMLInputElement>('input[type="checkbox"]')
    expect(dayTrade.element.checked).toBe(true)
    // 610,000 × 0.15% = 915.
    expect(field(wrapper, '證交稅').element.value).toBe('915')
    await dayTrade.setValue(false)
    expect(field(wrapper, '證交稅').element.value).toBe('1830')
  })

  it('keeps a fee typed from the statement, and can go back to the default', async () => {
    reset([])
    const wrapper = await open({ id: ID })
    await field(wrapper, '張數').setValue('1')
    await field(wrapper, '每股成交價').setValue('600')
    await field(wrapper, '手續費').setValue('240')
    await field(wrapper, '每股成交價').setValue('601')
    expect(field(wrapper, '手續費').element.value).toBe('240')
    const back = wrapper.findAll('button').find((b) => b.text().startsWith('改回預設'))!
    expect(back.text()).toBe('改回預設 239 元')
    await back.trigger('click')
    expect(field(wrapper, '手續費').element.value).toBe('239')
  })
})

const kindButton = (wrapper: Awaited<ReturnType<typeof open>>, label: string) =>
  wrapper.findAll('[role="radio"]').find((b) => b.text() === label)!

describe('TradeEditor: the price filled in from the quote', () => {
  it('takes a filled-in price back for an opening position, and fills it again after', async () => {
    reset([])
    quotes.value = { [ID]: { price: 612, prevClose: 600 } }
    const wrapper = await open({ id: ID })
    expect(field(wrapper, '每股成交價').element.value).toBe('612')
    await kindButton(wrapper, '期初部位').trigger('click')
    // The field is now the cost per share: today's price is not it.
    expect(field(wrapper, '每股成本').element.value).toBe('')
    await kindButton(wrapper, '賣出').trigger('click')
    expect(field(wrapper, '每股成交價').element.value).toBe('612')
  })

  it('keeps a price that was typed', async () => {
    reset([])
    quotes.value = { [ID]: { price: 612, prevClose: 600 } }
    const wrapper = await open({ id: ID })
    await field(wrapper, '每股成交價').setValue('580')
    await kindButton(wrapper, '期初部位').trigger('click')
    expect(field(wrapper, '每股成本').element.value).toBe('580')
  })

  it('fills in the new instrument’s price when another is picked', async () => {
    reset([])
    if (store.holdingOf(OTHER)) store.removeHolding(OTHER)
    quotes.value = {
      [ID]: { price: 612, prevClose: 600 },
      [OTHER]: { price: 105.5, prevClose: 104 },
    }
    const wrapper = await open({})
    const pickCode = async (code: string) => {
      field(wrapper, '選擇商品').element.focus()
      await field(wrapper, '選擇商品').setValue(code)
      await flushPromises()
      ;[...document.querySelectorAll<HTMLElement>('[role="option"]')]
        .find((option) => option.textContent?.trim().startsWith(code))!
        .click()
      await flushPromises()
    }
    await pickCode('2330')
    expect(field(wrapper, '每股成交價').element.value).toBe('612')
    await wrapper.find('button[aria-label="換一檔"]').trigger('click')
    await flushPromises()
    await pickCode('2317')
    expect(field(wrapper, '每股成交價').element.value).toBe('105.5')
  })
})

describe('TradeEditor: 全部賣出', () => {
  it('counts the shares held today, not a stock dividend still to come', async () => {
    // As 2881 in 2026: the cash went ex already (so the payout is not upcoming), the stock part
    // (1 NT$: 100 new shares per 1,000) goes ex tomorrow and is not held yet.
    const tomorrow = taipeiDate(new Date(Date.now() + 86_400_000))
    const upcoming: DividendPayout = {
      fiscalYear: '2025',
      period: 'FY',
      upcoming: false,
      cash: {
        amount: 1,
        exDate: '2026-07-02',
        payDate: '2026-08-01',
        recoveryDays: null,
        recoveryExpired: false,
      },
      stock: { amount: 1, exDate: tomorrow, payDate: null },
      previousClose: null,
      cashYield: null,
    }
    reset([{ ...buyToday, date: '2026-01-05' }])
    dividends.data.value = { payouts: [upcoming] }
    const wrapper = await open({ id: ID, side: 'sell' })
    expect(wrapper.text()).toContain('目前持有 1 張')
    expect(wrapper.text()).not.toContain('1 張 100 股')
  })
})

describe('TradeEditor: saving', () => {
  it('records the trade with the amounts in the fields', async () => {
    reset([])
    const wrapper = await open({ id: ID })
    await field(wrapper, '張數').setValue('1')
    await field(wrapper, '每股成交價').setValue('600')
    await wrapper.find('form').trigger('submit')
    expect(store.holdingOf(ID)!.trades).toEqual([
      { date: today, side: 'buy', shares: 1000, price: 600, fee: 239, tax: 0 },
    ])
    expect(wrapper.emitted('saved')).toEqual([[ID]])
  })

  it('shows the store’s refusal and saves nothing', async () => {
    reset([buyToday])
    const wrapper = await open({ id: ID, side: 'sell' })
    await field(wrapper, '張數').setValue('2')
    await field(wrapper, '每股成交價').setValue('610')
    await wrapper.find('form').trigger('submit')
    expect(wrapper.find('[role="alert"]').text()).toContain('只持有 1,000 股')
    expect(store.holdingOf(ID)!.trades).toHaveLength(1)
    expect(wrapper.emitted('saved')).toBeUndefined()
    // Editing the form clears the message.
    await field(wrapper, '張數').setValue('1')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('waits for the payouts before it can save', async () => {
    reset([])
    dividends.data.value = undefined
    const wrapper = await open({ id: ID })
    await field(wrapper, '張數').setValue('1')
    await field(wrapper, '每股成交價').setValue('600')
    const submit = wrapper.find<HTMLButtonElement>('button[type="submit"]')
    expect(submit.element.disabled).toBe(true)
    expect(footer(wrapper)).toContain('正在取得除權息資料')
    dividends.data.value = { payouts: [] }
    await flushPromises()
    expect(submit.element.disabled).toBe(false)
  })

  it('opens a stored sell with its own amounts, not the defaults', async () => {
    const sold: PositionTrade = {
      date: today,
      side: 'sell',
      shares: 500,
      price: 610,
      fee: 100,
      tax: 0,
    }
    reset([buyToday, sold])
    const wrapper = await open({ id: ID, index: 1 })
    expect(field(wrapper, '手續費').element.value).toBe('100')
    expect(field(wrapper, '證交稅').element.value).toBe('0')
    await wrapper.find('form').trigger('submit')
    expect(store.holdingOf(ID)!.trades[1]).toEqual(sold)
  })

  it('takes the defaults of a kind picked by hand', async () => {
    reset([{ ...buyToday, date: '2026-01-05' }])
    const wrapper = await open({ id: ID, index: 0 })
    expect(field(wrapper, '手續費').element.value).toBe('855')
    await wrapper
      .findAll('[role="radio"]')
      .find((b) => b.text() === '賣出')!
      .trigger('click')
    // A buy has no tax: the sell starts from the rule, 600,000 × 0.3%.
    expect(field(wrapper, '證交稅').element.value).toBe('1800')
    // The fee typed for the buy stays (both kinds have one).
    expect(field(wrapper, '手續費').element.value).toBe('855')
  })

  it('refuses to save over a trade changed since it was opened', async () => {
    reset([buyToday])
    const wrapper = await open({ id: ID, index: 0 })
    expect(field(wrapper, '張數').element.value).toBe('1')
    // Another device edits the same trade.
    store.updateTrade(ID, 0, { ...buyToday, price: 590 }, { today, payouts: [] })
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    expect(wrapper.find('[role="alert"]').text()).toContain('已在其他地方修改')
    expect(store.holdingOf(ID)!.trades[0]).toMatchObject({ price: 590 })
  })
})

const radios = (wrapper: Awaited<ReturnType<typeof open>>) =>
  wrapper.findAll('[role="radio"]').map((r) => r.text())

describe('TradeEditor: splits and capital reductions (ADR 0020「分割與減資」)', () => {
  const bought: PositionTrade = { ...buyToday, date: '2025-03-03', price: 180, fee: 0 }

  it('offers 分割／減資 for a held instrument only, not when picking one here', async () => {
    reset([bought])
    expect(radios(await open({ id: ID }))).toContain('分割／減資')
    document.body.innerHTML = ''
    expect(radios(await open({}))).not.toContain('分割／減資')
  })

  it('previews the shares and the average cost, and records the split', async () => {
    reset([bought])
    const wrapper = await open({ id: ID, side: 'adjust' })
    await field(wrapper, '日期').setValue('2025-06-18')
    await field(wrapper, '每 1 股變成幾股').setValue('4')
    expect(footer(wrapper)).toContain('1 張 → 4 張，平均成本 180.00 → 45.00')
    await wrapper.find('form').trigger('submit')
    expect(store.holdingOf(ID)!.trades).toEqual([
      bought,
      { date: '2025-06-18', side: 'adjust', ratio: 4 },
    ])
    expect(wrapper.emitted('saved')).toEqual([[ID]])
  })

  it('previews the cash returned off the cost', async () => {
    reset([bought])
    const wrapper = await open({ id: ID, side: 'adjust' })
    await field(wrapper, '日期').setValue('2025-06-18')
    await field(wrapper, '每 1 股變成幾股').setValue('0.85')
    await field(wrapper, '每股退還的現金').setValue('2')
    // 180,000 − 2,000 over 850 shares.
    expect(footer(wrapper)).toContain('1 張 → 850 股，平均成本 180.00 → 209.41，退還 2,000 元')
  })

  it('says why it cannot be saved yet', async () => {
    reset([bought])
    const wrapper = await open({ id: ID, side: 'adjust' })
    expect(footer(wrapper)).toContain('還沒有填每 1 股變成幾股')
    await field(wrapper, '每 1 股變成幾股').setValue('1')
    expect(footer(wrapper)).toContain('股數與現金都沒有變動')
    expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeDefined()
  })

  it('opens a stored split with its fields, as a split only, and saves the edit', async () => {
    reset([bought, { date: '2025-06-18', side: 'adjust', ratio: 4, note: '一拆四' }])
    const wrapper = await open({ id: ID, index: 1 })
    expect(wrapper.find('h1').text()).toBe('編輯分割／減資')
    expect(radios(wrapper)).toEqual([])
    expect(field(wrapper, '每 1 股變成幾股').element.value).toBe('4')
    expect(field(wrapper, '備註').element.value).toBe('一拆四')
    await field(wrapper, '每 1 股變成幾股').setValue('5')
    await wrapper.find('form').trigger('submit')
    expect(store.holdingOf(ID)!.trades[1]).toEqual({
      date: '2025-06-18',
      side: 'adjust',
      ratio: 5,
      note: '一拆四',
    })
  })

  it('sells in new shares after a split: 目前持有 and 全部賣出 count them', async () => {
    reset([bought, { date: '2025-06-18', side: 'adjust', ratio: 4 }])
    const wrapper = await open({ id: ID, side: 'sell' })
    expect(wrapper.text()).toContain('目前持有 4 張')
    await wrapper
      .findAll('button')
      .find((b) => b.text() === '全部賣出')!
      .trigger('click')
    expect(field(wrapper, '張數').element.value).toBe('4')
  })
})

const visit = () => {
  const memory = { scroll: 0, state: new Map<string, unknown>() }
  return async (props: Record<string, unknown>) => {
    const provide = { [PAGE_MEMORY as symbol]: () => memory }
    const wrapper = mount(TradeEditor, { props, attachTo: document.body, global: { provide } })
    await flushPromises()
    return wrapper
  }
}

describe('TradeEditor: come back to', () => {
  it('is as far as it was filled in, with the fee by settings changed meanwhile', async () => {
    reset([])
    const arrive = visit()
    const first = await arrive({ id: ID })
    await field(first, '張數').setValue('2')
    await field(first, '每股成交價').setValue('600')
    first.unmount()
    store.setSettings({
      fees: { discount: 1, minFee: 20, minFeeOddLot: 1 },
      cashDividends: 'income',
    })
    const again = await arrive({ id: ID })
    expect(field(again, '張數').element.value).toBe('2')
    expect(field(again, '每股成交價').element.value).toBe('600')
    expect(field(again, '手續費').element.value).toBe('1710')
  })

  it('keeps what was changed of a stored trade, and is empty after saving', async () => {
    reset([buyToday])
    const arrive = visit()
    const first = await arrive({ id: ID, index: 0 })
    await field(first, '每股成交價').setValue('610')
    first.unmount()
    const again = await arrive({ id: ID, index: 0 })
    expect(field(again, '每股成交價').element.value).toBe('610')
    await again.get('form').trigger('submit')
    expect(again.emitted('saved')).toHaveLength(1)
    again.unmount()
    store.updateTrade(ID, 0, { ...buyToday, price: 700 }, { today, payouts: [] })
    expect(field(await arrive({ id: ID, index: 0 }), '每股成交價').element.value).toBe('700')
  })
})
