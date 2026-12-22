// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'

import Spinner from '@/ui/loading/Spinner.vue'

import SpreadSection from './SpreadSection.vue'

const quote = (id: InstrumentId, price: number): Quote => ({
  id,
  name: id,
  price,
  prevClose: price,
  open: null,
  high: null,
  low: null,
  volume: null,
  limitUp: null,
  limitDown: null,
  bids: [],
  asks: [],
  time: 0,
})

const quotes = {
  'tse:t00': quote('tse:t00', 38976.81),
  'fut:WTX&': quote('fut:WTX&', 39136),
  'fut:WTX@': quote('fut:WTX@', 39219),
}
const spotTrading = ref(true)
vi.mock('@/queries/market-phase', () => ({
  useMarketPhases: () =>
    computed(
      () => (id: InstrumentId) =>
        id === 'tse:t00' && !spotTrading.value
          ? { trading: false, label: '收盤' }
          : { trading: true, label: '盤中' },
    ),
}))

const rowsOf = (wrapper: ReturnType<typeof mount>) =>
  wrapper.findAll('dl > div').map((row) => ({
    label: row.get('dt').text(),
    value: row.get('dd').text(),
    hint: row.attributes('data-tooltip'),
  }))

describe('SpreadSection', () => {
  it('names the basis 正價差 while the index trades, beside the month spread', () => {
    spotTrading.value = true
    const wrapper = mount(SpreadSection, { props: { instrumentId: 'fut:WTX&', quotes } })
    expect(rowsOf(wrapper).map(({ label, value }) => [label, value])).toEqual([
      ['期現價差', '+159.19 正價差'],
      ['近遠月價差', '+83 正價差'],
    ])
    expect(wrapper.text()).not.toContain('收盤')
  })

  it('does not call the gap to the index close a basis once the index has closed', () => {
    spotTrading.value = false
    const wrapper = mount(SpreadSection, { props: { instrumentId: 'fut:WTX&', quotes } })
    const [first] = rowsOf(wrapper)
    expect(first!.label).toBe('對加權收盤')
    expect(first!.value).toBe('+159.19')
    expect(first!.hint).toContain('不是期現價差')
    expect(wrapper.get('p').text()).toContain('加權指數收盤')
  })

  it('says which prices are missing instead of leaving the tab blank', () => {
    spotTrading.value = true
    const onlySelf = { 'fut:WTX&': quotes['fut:WTX&'] }
    const wrapper = mount(SpreadSection, { props: { instrumentId: 'fut:WTX&', quotes: onlySelf } })
    expect(rowsOf(wrapper)).toEqual([])
    expect(wrapper.get('p').text()).toMatch(/^目前算不出價差：加權、台指期次月沒有價格/)
  })

  it('shows it is loading while the first answer is on its way', () => {
    const wrapper = mount(SpreadSection, {
      props: { instrumentId: 'fut:WTX&', quotes: {}, loading: true },
    })
    expect(wrapper.findComponent(Spinner).exists()).toBe(true)
    expect(wrapper.find('p').exists()).toBe(false)
  })
})
