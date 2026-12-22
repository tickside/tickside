// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import type { DividendPayout } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import type { PositionRecord, PositionTrade } from '@tickside/core/domain/position'
import { useAlerts } from '@/stores/alerts'
import { useHoldings } from '@/stores/holdings'
import { currentToast, dismissToast } from '@/ui/toast/toast'

import HoldingPage from './HoldingPage.vue'

const ID = 'tse:2330' as InstrumentId
const today = taipeiDate(new Date())

// Network: the payouts (a test decides), one quote, no names to look up.
const dividends = {
  data: ref<{ payouts: DividendPayout[] } | undefined>({ payouts: [] }),
  isError: ref(false),
  error: ref(null),
  refetch: vi.fn<() => void>(),
}
vi.mock('@/queries/company-history', () => ({ useDividendHistory: () => dividends }))
const quotes = ref<Record<string, unknown>>({})
vi.mock('@/queries/quotes', () => ({
  useQuotes: () => ({ data: quotes, isLoading: ref(false) }),
}))
vi.mock('@/queries/known-names', () => ({ useKnownNames: () => ({ nameOf: () => '台積電' }) }))

const holdings = useHoldings()
const alerts = useAlerts()

const cashDividend = (exDate: string, perShare: number): DividendPayout => ({
  fiscalYear: '2025',
  period: 'FY',
  upcoming: false,
  cash: { amount: perShare, exDate, payDate: exDate, recoveryDays: null, recoveryExpired: false },
  stock: null,
  previousClose: null,
  cashYield: null,
})

function reset(trades: PositionRecord[]) {
  if (holdings.holdingOf(ID)) holdings.removeHolding(ID)
  for (const trade of trades) holdings.addTrade(ID, trade, { today, payouts: [] })
}

async function open() {
  const wrapper = mount(HoldingPage, { props: { id: ID }, attachTo: document.body })
  await flushPromises()
  return wrapper
}
type Wrapper = Awaited<ReturnType<typeof open>>
/** The figure next to a label among the small figures under the title. */
const stat = (wrapper: Wrapper, label: string) =>
  wrapper
    .findAll('dl > div')
    .find((item) => item.find('dt').text() === label)
    ?.find('dd')
    .text()
/** The page's one figure in the title row (`未實現` held, `已實现` closed): its text and hover. */
const headline = (wrapper: Wrapper, label: '未實現' | '已實現') => {
  const group = wrapper.find(`header [role="group"][aria-label="${label}"]`)
  return group.exists() ? { text: group.text(), hint: group.attributes('data-tooltip') } : undefined
}
/** The 年度 rows by their first cell: 合計 or a year, with the realized, dividends, fees cells. */
async function yearRows(wrapper: Wrapper) {
  await showTab(wrapper, '年度')
  return panel(wrapper)
    .findAll('[role="table"] [role="row"]')
    .slice(1)
    .map((row) => row.findAll('[role="rowheader"], [role="cell"]').map((cell) => cell.text()))
}
/** Selects a tab the way a click does (reka selects on mouse down). */
async function showTab(wrapper: Wrapper, name: string) {
  const trigger = wrapper.findAll('[role="tab"]').find((t) => t.text().startsWith(name))!
  await trigger.trigger('mousedown', { button: 0, ctrlKey: false })
  await flushPromises()
}
/** The shown tab's name and the text of its panel. */
const panel = (wrapper: Wrapper) => wrapper.find('[role="tabpanel"][data-state="active"]')
const selectedTab = (wrapper: Wrapper) => wrapper.find('[role="tab"][aria-selected="true"]').text()

beforeAll(() => Promise.all([holdings.ready, alerts.ready]))
beforeEach(() => {
  dividends.data.value = { payouts: [] }
  dividends.isError.value = false
  dividends.refetch.mockClear()
  quotes.value = {}
  for (const alert of alerts.alerts.value) alerts.remove(alert.id)
  holdings.setSettings({
    fees: { discount: 0.28, minFee: 20, minFeeOddLot: 1 },
    cashDividends: 'income',
  })
  dismissToast()
})
afterEach(() => (document.body.innerHTML = ''))

const opening: PositionTrade = {
  date: '2026-01-05',
  side: 'buy',
  shares: 1000,
  price: 600,
  fee: 0,
  tax: 0,
  opening: true,
}

describe('HoldingPage: figures', () => {
  it('shows the break-even on a tick: 602.05 is 603, not 602', async () => {
    reset([opening])
    quotes.value = { [ID]: { id: ID, name: '台積電', price: 610, prevClose: 600, time: 0 } }
    const wrapper = await open()
    expect(stat(wrapper, '兩平價')).toBe('603')
  })

  it('counts as 股利 only what did not lower the cost, and shows that part apart', async () => {
    holdings.setSettings({
      fees: { discount: 0.28, minFee: 20, minFeeOddLot: 1 },
      cashDividends: 'reduce-cost',
    })
    reset([opening])
    dividends.data.value = { payouts: [cashDividend('2026-06-11', 5)] }
    const wrapper = await open()
    expect(stat(wrapper, '攤低成本')).toBe('5,000 元預估')
    expect(stat(wrapper, '成本')).toBe('595,000 元')
    expect((await yearRows(wrapper)).find((row) => row[0] === '2026')?.[2]).toBe('0')
  })

  it('lists no 攤低成本 when dividends are income, and the dividends under 年度', async () => {
    reset([opening])
    dividends.data.value = { payouts: [cashDividend('2026-06-11', 5)] }
    const wrapper = await open()
    expect(stat(wrapper, '攤低成本')).toBeUndefined()
    expect((await yearRows(wrapper)).find((row) => row[0] === '2026')?.[2]).toBe('5,000')
  })

  it('heads the page with one figure, the unrealized; the selling costs are in its hover', async () => {
    reset([opening])
    quotes.value = { [ID]: { id: ID, name: '台積電', price: 610, prevClose: 600, time: 0 } }
    const wrapper = await open()
    // 610,000 less the selling fee (0.1425 % × 2.8 折 = 243) and the tax (0.3 % = 1,830), less
    // the cost.
    const figure = headline(wrapper, '未實現')
    expect(figure?.text).toBe('+7,927元未實現+1.32%')
    expect(figure?.hint).toContain(
      '市值 610,000 − 預估賣出手續費 243 − 證交稅 1,830 − 成本 600,000',
    )
    // Under it: what it is made of and the day, then the prices to sell against.
    expect(stat(wrapper, '市值')).toBe('610,000 元')
    expect(stat(wrapper, '成本')).toBe('600,000 元')
    expect(stat(wrapper, '今日')).toBe('+10,000 元')
    expect(stat(wrapper, '平均成本')).toBe('600.00')
    // One place per figure: not a second strip of the same sums, no 已實現 above the tabs.
    expect(wrapper.text().split('+7,927')).toHaveLength(2)
    expect(headline(wrapper, '已實現')).toBeUndefined()
    expect(stat(wrapper, '已實現')).toBeUndefined()
  })

  it('shows what a closed position came to, with no figures of a held one', async () => {
    reset([
      opening,
      { date: '2026-02-02', side: 'sell', shares: 1000, price: 650, fee: 259, tax: 1950 },
    ])
    const wrapper = await open()
    expect(headline(wrapper, '已實現')?.text).toBe('+47,791元已實現')
    expect(headline(wrapper, '未實現')).toBeUndefined()
    expect(stat(wrapper, '股利')).toBe('0 元預估')
    expect(stat(wrapper, '市值')).toBeUndefined()
    expect(stat(wrapper, '兩平價')).toBeUndefined()
    // Nothing held and no stops left: no 停損停利 line, and no 賣出.
    expect(wrapper.find('section[aria-labelledby="holding-stops"]').exists()).toBe(false)
    expect(wrapper.findAll('button').some((b) => b.text() === '賣出')).toBe(false)
  })
})

describe('HoldingPage: tabs', () => {
  it('opens on 紀錄 with the trades, and mounts 股利 and 年度 only when shown', async () => {
    reset([opening])
    dividends.data.value = { payouts: [cashDividend('2026-06-11', 5)] }
    const wrapper = await open()
    expect(selectedTab(wrapper)).toBe('紀錄1')
    expect(panel(wrapper).text()).toContain('期初 1 張')
    expect(wrapper.text()).not.toContain('除息')

    await showTab(wrapper, '股利')
    expect(selectedTab(wrapper)).toBe('股利1')
    expect(panel(wrapper).text()).toContain('每股 5 元 × 1,000 股')
    expect(panel(wrapper).text()).toContain('5,000 元')
    expect(panel(wrapper).text()).toContain('未扣二代健保補充保費與匯費')
    expect(panel(wrapper).text()).not.toContain('期初 1 張')
  })

  it('says why 股利 and 年度 are empty while the payouts load', async () => {
    reset([opening])
    dividends.data.value = undefined
    const wrapper = await open()
    await showTab(wrapper, '股利')
    expect(panel(wrapper).text()).toBe('除權息資料載入中…')
    await showTab(wrapper, '年度')
    expect(panel(wrapper).text()).toBe('除權息資料載入中…')
  })

  it('records a buy or a sell from the tab row, whichever tab is shown', async () => {
    reset([opening])
    const wrapper = await open()
    await showTab(wrapper, '年度')
    const button = (name: string) => wrapper.findAll('button').find((b) => b.text() === name)!
    await button('買進').trigger('click')
    await button('賣出').trigger('click')
    expect(wrapper.emitted('record')).toEqual([['buy'], ['sell']])
  })
})

const section = (wrapper: Wrapper) => wrapper.find('section[aria-labelledby="holding-stops"]')
/** The folded line's button; absent when there is nothing to open. */
const stopsLine = (wrapper: Wrapper) => section(wrapper).find('button[aria-expanded]')

describe('HoldingPage: 停損停利', () => {
  it('says the payouts are loading, not that the position is flat, with nothing to open', async () => {
    reset([opening])
    dividends.data.value = undefined
    const wrapper = await open()
    expect(section(wrapper).text()).toContain('除權息資料載入中')
    expect(section(wrapper).text()).not.toContain('持有中的部位才能')
    expect(stopsLine(wrapper).exists()).toBe(false)
  })

  it('says the payouts failed when they did', async () => {
    reset([opening])
    dividends.data.value = undefined
    dividends.isError.value = true
    const wrapper = await open()
    expect(section(wrapper).text()).toContain('除權息資料沒有取到')
  })

  it('stays folded to one line: 未設定 when none, the stops set when some', async () => {
    reset([opening])
    const wrapper = await open()
    expect(stopsLine(wrapper).attributes('aria-expanded')).toBe('false')
    expect(stopsLine(wrapper).text()).toBe('停損停利未設定')
    expect(wrapper.find('input[aria-label^="停利"]').exists()).toBe(false)

    alerts.add({
      target: { kind: 'instruments', ids: [ID] },
      conditions: [{ metric: 'holding-return', op: 'lte', value: -0.1 }],
      repeat: 'once',
      cooldownMinutes: 10,
    })
    await flushPromises()
    expect(stopsLine(wrapper).text()).toBe('停損停利停損 −10%')

    await stopsLine(wrapper).trigger('click')
    expect(stopsLine(wrapper).attributes('aria-expanded')).toBe('true')
    expect(section(wrapper).text()).toContain('停損：持有虧損 ≥ 10%')
  })

  it('says a paused stop is not watching, on the folded line', async () => {
    reset([opening])
    const added = alerts.add({
      target: { kind: 'instruments', ids: [ID] },
      conditions: [{ metric: 'holding-return', op: 'gte', value: 0.2 }],
      repeat: 'once',
      cooldownMinutes: 10,
    })
    alerts.setEnabled(added, false)
    const wrapper = await open()
    expect(stopsLine(wrapper).text()).toBe('停損停利停利 +20% 已暫停')
  })

  it('keeps the field that failed and says which one, the other created', async () => {
    reset([opening])
    // A 停損 of 10 % exists already: creating it again is refused as a duplicate.
    alerts.add({
      target: { kind: 'instruments', ids: [ID] },
      conditions: [{ metric: 'holding-return', op: 'lte', value: -0.1 }],
      repeat: 'once',
      cooldownMinutes: 10,
    })
    const wrapper = await open()
    await stopsLine(wrapper).trigger('click')
    const add = section(wrapper)
      .findAll('button')
      .find((b) => b.text() === '新增')!
    await add.trigger('click')
    const gain = wrapper.find<HTMLInputElement>('input[aria-label^="停利"]')
    const loss = wrapper.find<HTMLInputElement>('input[aria-label^="停損"]')
    await gain.setValue('20')
    await loss.setValue('10')
    await section(wrapper).find('form').trigger('submit')
    expect(currentToast.value?.message).toBe('已建立停利提醒；停損沒有建立：已經有相同的提醒')
    expect(currentToast.value?.tone).toBe('warning')
    expect(gain.element.value).toBe('')
    expect(loss.element.value).toBe('10')
    expect(
      alerts.alerts.value.filter((a) => a.conditions[0]!.metric === 'holding-return'),
    ).toHaveLength(2)
  })

  it('shows a stop-loss price on a tick at or below the threshold', async () => {
    reset([opening])
    const wrapper = await open()
    await stopsLine(wrapper).trigger('click')
    await wrapper.find<HTMLInputElement>('input[aria-label^="停損"]').setValue('10')
    // An average of 600: −10 % net of the selling costs is reached at 541.84; the alert holds
    // from 541 down (at 542 the loss is 9.97 %).
    expect(section(wrapper).text()).toContain('約 541 元')
  })
})

/** The rows of 紀錄, the tab the page opens on. */
const records = (wrapper: Wrapper) => {
  expect(selectedTab(wrapper)).toMatch(/^紀錄/)
  return panel(wrapper)
    .findAll('li')
    .map((li) => li.text())
}

describe('HoldingPage: splits (ADR 0020「分割與減資」)', () => {
  // 0050-like: 1 張 at 190 before a 1-for-4 split, now 50 a share.
  const ETF = { date: '2025-03-03', side: 'buy', shares: 1000, price: 190, fee: 0, tax: 0 } as const
  const split: PositionRecord = { date: '2025-06-18', side: 'adjust', ratio: 4, note: '一拆四' }
  const at50 = { [ID]: { id: ID, name: '台積電', price: 50, prevClose: 50, time: 0 } }

  it('lists the split among the trades with what it did to the shares', async () => {
    reset([ETF, split])
    quotes.value = at50
    const wrapper = await open()
    const row = records(wrapper).find((text) => text.includes('分割'))
    expect(row).toContain('每 1 股變成 4 股')
    expect(row).toContain('1 張 → 4 張')
    expect(row).toContain('一拆四')
    expect(stat(wrapper, '平均成本')).toBe('47.50')
  })

  it('opens the split for editing like a trade', async () => {
    reset([ETF, split])
    const wrapper = await open()
    const row = panel(wrapper)
      .findAll('li button')
      .find((b) => b.text().includes('分割'))!
    // Read as shown, after the action: the effect is in its name, not cut off by an aria-label.
    expect(row.attributes('aria-label')).toBeUndefined()
    expect(row.text()).toMatch(/^編輯\s*2025\/6\/18/)
    await row.trigger('click')
    expect(wrapper.emitted('edit')).toEqual([[1]])
  })

  it('says a split made while nothing was held changed nothing', async () => {
    reset([split, { ...ETF, date: '2025-07-01' }])
    const wrapper = await open()
    expect(records(wrapper).find((text) => text.includes('分割'))).toContain('當時沒有持股')
  })

  it('asks about a split when the loss is over half, and offers to record one', async () => {
    reset([ETF])
    quotes.value = at50
    const wrapper = await open()
    const ask = wrapper.findAll('button').find((b) => b.text() === '記一筆分割或減資')
    expect(ask).toBeDefined()
    await ask!.trigger('click')
    expect(wrapper.emitted('record')).toEqual([['adjust']])
  })

  it('does not ask once a split is recorded', async () => {
    reset([ETF, split])
    quotes.value = at50
    const wrapper = await open()
    expect(wrapper.text()).not.toContain('記一筆分割或減資')
  })
})

describe('HoldingPage: 年度彙總', () => {
  // 2 張 at 500; 1 張 sold at 550 in 2025 and 500 股 at 600 in 2026 (no fees: round gains).
  const acrossYears: PositionRecord[] = [
    { date: '2025-03-03', side: 'buy', shares: 2000, price: 500, fee: 0, tax: 0 },
    { date: '2025-06-02', side: 'sell', shares: 1000, price: 550, fee: 0, tax: 0 },
    { date: '2026-02-02', side: 'sell', shares: 500, price: 600, fee: 0, tax: 0 },
  ]

  it('adds the years up in a 合計 row first, while held', async () => {
    reset(acrossYears)
    const wrapper = await open()
    const rows = await yearRows(wrapper)
    expect(rows.map((row) => row.slice(0, 2))).toEqual([
      ['合計', '+100,000'],
      ['2026', '+50,000'],
      ['2025', '+50,000'],
    ])
  })

  it('has no 合計 row when it would add nothing up: a dividend paid the next year', async () => {
    // One year of trades and a dividend paid in January: two rows, each column in one of them.
    reset([opening])
    const next = String(Number(today.slice(0, 4)) + 1)
    dividends.data.value = {
      payouts: [
        {
          ...cashDividend(today, 7),
          cash: {
            amount: 7,
            exDate: today,
            payDate: `${next}-01-07`,
            recoveryDays: null,
            recoveryExpired: false,
          },
        },
      ],
    }
    const wrapper = await open()
    expect((await yearRows(wrapper)).map((row) => row[0]!.slice(0, 4))).toEqual([
      next,
      today.slice(0, 4),
    ])
  })

  it('has no 合計 row over one year, nor once closed (the title row is the total)', async () => {
    reset([opening])
    const held = await open()
    expect((await yearRows(held)).map((row) => row[0])).toEqual(['2026'])
    held.unmount()

    reset([
      ...acrossYears,
      { date: '2026-03-02', side: 'sell', shares: 500, price: 600, fee: 0, tax: 0 },
    ])
    const closed = await open()
    expect(headline(closed, '已實現')?.text).toBe('+150,000元已實現')
    expect((await yearRows(closed)).map((row) => row[0])).toEqual(['2026', '2025'])
  })

  it('marks a year whose dividends are not paid yet', async () => {
    reset([opening])
    const payDate = `${Number(today.slice(0, 4)) + 1}-01-07`
    dividends.data.value = {
      payouts: [
        {
          ...cashDividend(today, 7),
          cash: { amount: 7, exDate: today, payDate, recoveryDays: null, recoveryExpired: false },
        },
      ],
    }
    const wrapper = await open()
    await showTab(wrapper, '年度')
    const rows = panel(wrapper).findAll('[role="table"] [role="row"]')
    const next = rows.find((r) => r.text().startsWith(payDate.slice(0, 4)))
    expect(next?.text()).toContain('待發放')
    expect(next?.text()).toContain('7,000')
    const thisYear = rows.find((r) => r.text().startsWith(today.slice(0, 4)))
    expect(thisYear?.text()).not.toContain('待發放')
  })
})

const button = (wrapper: Wrapper, name: string) =>
  wrapper.findAll('button').find((b) => b.text() === name)

describe('HoldingPage: ways out', () => {
  it('explains a sale of more than was held, and offers to record a split', async () => {
    // Recorded when the payouts had a stock dividend (2 元: 200 shares per 1,000) that they no
    // longer have: the sale of 1,200 is more than the 1,000 held without it.
    reset([opening])
    const stock: DividendPayout = {
      ...cashDividend('2026-01-20', 0),
      cash: null,
      stock: { amount: 2, exDate: '2026-01-20', payDate: null },
    }
    holdings.addTrade(
      ID,
      { date: '2026-02-02', side: 'sell', shares: 1200, price: 650, fee: 0, tax: 0 },
      { today, payouts: [stock] },
    )
    const wrapper = await open()
    const alert = wrapper.find('[role="alert"]')
    expect(alert.text()).toContain('交易紀錄對不上')
    expect(alert.text()).toContain('賣出 1,200 股，但當時只持有 1,000 股')
    // No figures from a history that does not add up.
    expect(headline(wrapper, '未實現')).toBeUndefined()
    expect(stat(wrapper, '市值')).toBeUndefined()
    // The sale is marked in 紀錄, and the stops say why none can be set.
    expect(records(wrapper).find((text) => text.includes('賣出'))).toContain('超過持有')
    expect(section(wrapper).text()).toContain('交易紀錄對不上')
    await alert
      .findAll('button')
      .find((b) => b.text() === '記一筆分割或減資')!
      .trigger('click')
    expect(wrapper.emitted('record')).toEqual([['adjust']])
  })

  it('retries the payouts when they failed', async () => {
    reset([opening])
    dividends.data.value = undefined
    dividends.isError.value = true
    const wrapper = await open()
    expect(wrapper.find('[role="alert"]').text()).toContain('股利資料沒取到')
    expect(dividends.refetch).not.toHaveBeenCalled()
    await button(wrapper, '重試')!.trigger('click')
    expect(dividends.refetch).toHaveBeenCalledTimes(1)
  })

  it('asks before deleting the whole holding, saying how much goes and where', async () => {
    reset([opening, { ...opening, date: '2026-02-02', opening: undefined }])
    const wrapper = await open()
    await button(wrapper, '刪除這檔的全部紀錄')!.trigger('click')
    const question = wrapper.find('[role="group"][aria-labelledby]')
    expect(question.text()).toContain('刪除台積電的 2 筆紀錄？其他電腦上的也會一起刪除。')
    // Nothing gone yet, and the focus is on 取消: a second Enter does not delete.
    expect(holdings.holdingOf(ID)?.trades).toHaveLength(2)
    expect(wrapper.emitted('back')).toBeUndefined()
    expect(document.activeElement?.textContent?.trim()).toBe('取消')
  })

  it('changes nothing when cancelled, by 取消 or Esc, and gives the focus back', async () => {
    reset([opening])
    const wrapper = await open()
    await button(wrapper, '刪除這檔的全部紀錄')!.trigger('click')
    await button(wrapper, '取消')!.trigger('click')
    await flushPromises()
    expect(holdings.holdingOf(ID)?.trades).toEqual([opening])
    expect(wrapper.find('[role="group"][aria-labelledby]').exists()).toBe(false)
    expect(document.activeElement?.textContent?.trim()).toBe('刪除這檔的全部紀錄')

    await button(wrapper, '刪除這檔的全部紀錄')!.trigger('click')
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.activeElement!.dispatchEvent(esc)
    await flushPromises()
    // Consumed, so the app does not also go back a page.
    expect(esc.defaultPrevented).toBe(true)
    expect(wrapper.find('[role="group"][aria-labelledby]').exists()).toBe(false)
    expect(holdings.holdingOf(ID)?.trades).toEqual([opening])
    expect(currentToast.value).toBeNull()
  })

  it('deletes once confirmed, goes back, and the toast still brings it back', async () => {
    reset([opening])
    const wrapper = await open()
    await button(wrapper, '刪除這檔的全部紀錄')!.trigger('click')
    await button(wrapper, '刪除全部紀錄')!.trigger('click')
    expect(wrapper.emitted('back')).toHaveLength(1)
    expect(holdings.holdingOf(ID)).toBeUndefined()
    expect(currentToast.value?.message).toBe('已刪除台積電的全部紀錄')
    currentToast.value!.action!.run()
    expect(holdings.holdingOf(ID)?.trades).toEqual([opening])
  })

  it('opens the instrument from 詳情', async () => {
    reset([opening])
    const wrapper = await open()
    await wrapper
      .findAll('button')
      .find((b) => b.text().startsWith('詳情'))!
      .trigger('click')
    expect(wrapper.emitted('openInstrument')).toHaveLength(1)
  })
})
