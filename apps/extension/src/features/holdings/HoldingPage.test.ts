// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import type { DividendPayout } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import type { PositionTrade } from '@tickside/core/domain/position'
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
  refetch: () => {},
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

function reset(trades: PositionTrade[]) {
  if (holdings.holdingOf(ID)) holdings.removeHolding(ID)
  for (const trade of trades) holdings.addTrade(ID, trade, { today, payouts: [] })
}

async function open() {
  const wrapper = mount(HoldingPage, { props: { id: ID }, attachTo: document.body })
  await flushPromises()
  return wrapper
}
type Wrapper = Awaited<ReturnType<typeof open>>
/** The figure next to a label in the position grid. */
const stat = (wrapper: Wrapper, label: string) =>
  wrapper
    .findAll('dl > div')
    .find((item) => item.find('dt').text() === label)
    ?.find('dd')
    .text()

beforeAll(() => Promise.all([holdings.ready, alerts.ready]))
beforeEach(() => {
  dividends.data.value = { payouts: [] }
  dividends.isError.value = false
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
    expect(stat(wrapper, '股利')).toBe('0預估')
    expect(stat(wrapper, '攤低成本')).toBe('5,000預估')
  })

  it('lists no 攤低成本 when dividends are income', async () => {
    reset([opening])
    dividends.data.value = { payouts: [cashDividend('2026-06-11', 5)] }
    const wrapper = await open()
    expect(stat(wrapper, '股利')).toBe('5,000預估')
    expect(stat(wrapper, '攤低成本')).toBeUndefined()
  })
})

const section = (wrapper: Wrapper) => wrapper.find('section[aria-labelledby="holding-stops"]')

describe('HoldingPage: 停損停利', () => {
  it('says the payouts are loading, not that the position is flat', async () => {
    reset([opening])
    dividends.data.value = undefined
    const wrapper = await open()
    expect(section(wrapper).text()).toContain('除權息資料載入中')
    expect(section(wrapper).text()).not.toContain('持有中的部位才能')
  })

  it('says the payouts failed when they did', async () => {
    reset([opening])
    dividends.data.value = undefined
    dividends.isError.value = true
    const wrapper = await open()
    expect(section(wrapper).text()).toContain('除權息資料沒有取到')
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
    await wrapper.find<HTMLInputElement>('input[aria-label^="停損"]').setValue('10')
    // An average of 600: −10 % net of the selling costs is reached at 541.84; the alert holds
    // from 541 down (at 542 the loss is 9.97 %).
    expect(section(wrapper).text()).toContain('約 541 元')
  })
})
