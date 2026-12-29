// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import type { Series } from '@tickside/core/compute/stock-features/history'
import type { Quote } from '@tickside/core/domain/quote'
import { buildCondition, TEMPLATES } from '@/compute/alert-templates'
import type { AlertCondition } from '@/domain/alerts'
import { useAlerts } from '@/stores/alerts'
import { PAGE_MEMORY } from '@/ui/page/page-memory'
import { currentToast } from '@/ui/toast/toast'

import AlertEditor from './AlertEditor.vue'
import TargetPicker from './TargetPicker.vue'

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

// Quotes and the security list come from the network: the editor only needs a quote, which a
// test may move.
const quotes = ref<Record<string, Quote>>({ 'tse:2330': QUOTE })
vi.mock('@/queries/quotes', () => ({
  useQuotes: () => ({ data: quotes }),
}))
// Chip series a test may set; other history stays unknown.
const chipData = {
  institutional: ref<Record<string, Series<'institutional'>>>({}),
  margin: ref<Record<string, Series<'margin'>>>({}),
}
vi.mock('@/queries/alert-history', () => ({
  useAlertHistory: () => ({
    daily: ref({}),
    intraday: ref({}),
    institutional: chipData.institutional,
    margin: chipData.margin,
    loading: ref(false),
  }),
}))
// Access to Nasdaq (US extended hours): granted or not per test; a request answers `answer`.
const nasdaq = { granted: ref(false), answer: false, requests: 0 }
vi.mock('@/queries/extended-quotes', () => ({
  useNasdaqAccess: () => ({
    granted: nasdaq.granted,
    known: ref(true),
    request: async () => {
      nasdaq.requests++
      nasdaq.granted.value = nasdaq.answer
      return nasdaq.answer
    },
  }),
}))
vi.mock('@/queries/directory', () => ({
  useLocalDirectory: () => ({ data: ref([]), isFetching: ref(false), isError: ref(false) }),
  useUsSearch: () => ({ data: ref([]), isFetching: ref(false) }),
}))

/** Numbers to store per unit: a fraction, against the template (漲幅 ≥ −2%), no number. */
const SAMPLE_VALUES = {
  percent: [0.25, -2],
  price: [1234.5],
  number: [7],
  volume: [1500],
  none: [null],
} as const satisfies Record<string, readonly (number | null)[]>

const t = (id: string) => TEMPLATES.find((template) => template.id === id)!

async function open(props: { alertId?: string; instrumentId?: 'tse:2330' | 'us:AAPL' }) {
  const wrapper = mount(AlertEditor, { props, attachTo: document.body })
  await flushPromises()
  return wrapper
}

/** The 時段 control's two options (US extended hours), in order. */
const sessions = (wrapper: Awaited<ReturnType<typeof open>>) =>
  wrapper.findAll('[role="radiogroup"][aria-label="時段"] [role="radio"]')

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

  it('opens a stored direction on its switch, and switching keeps the number', async () => {
    fakeBrowser.reset()
    const store = useAlerts()
    await store.ready
    const id = store.add({
      target: { kind: 'instruments', ids: ['tse:2330'] },
      conditions: [{ metric: 'move', op: 'lte', value: -0.02, params: { minutes: 3 } }],
      repeat: 'once',
      cooldownMinutes: 10,
    })

    const edited = await open({ alertId: id })
    expect(edited.get('[role="combobox"][aria-label="條件"]').text()).toBe('急漲／急跌')
    const checked = () =>
      edited
        .findAll('[aria-label="方向"] [role="radio"]')
        .map((b) => [b.text(), b.attributes('aria-checked')])
    expect(checked()).toEqual([
      ['急漲', 'false'],
      ['急跌', 'true'],
    ])
    await edited.findAll('[aria-label="方向"] [role="radio"]')[0]!.trigger('click')
    expect(checked()[0]).toEqual(['急漲', 'true'])
    expect(edited.get<HTMLInputElement>('input[aria-label="急漲 ≥ 的數值"]').element.value).toBe(
      '2',
    )
    await edited.get('form').trigger('submit')
    expect(store.find(id)!.conditions).toEqual([
      { metric: 'move', op: 'gte', value: 0.02, params: { minutes: 3 } },
    ])
    edited.unmount()
  })

  it('offers no interval for a post-close 每次成立, which counts data days', async () => {
    fakeBrowser.reset()
    const store = useAlerts()
    await store.ready
    const id = store.add({
      target: { kind: 'instruments', ids: ['tse:2330'] },
      conditions: [{ metric: 'foreign-net', op: 'lte', value: -1000 }],
      repeat: 'rearm',
      cooldownMinutes: 30,
    })

    const edited = await open({ alertId: id })
    expect(edited.find('[aria-label="最短間隔"]').exists()).toBe(false)
    expect(edited.text()).toContain('前一個資料日不成立、這個資料日成立才通知')
    expect(edited.text()).toContain('外資賣超 ≥ 1,000 張時通知，每次重新成立都通知')
    expect(edited.text()).not.toContain('間隔 30 分鐘')
    edited.unmount()

    // The same frequency on an intraday condition keeps its interval.
    const intraday = store.add({
      target: { kind: 'instruments', ids: ['tse:2330'] },
      conditions: [{ metric: 'change', op: 'gte', value: 0.03 }],
      repeat: 'rearm',
      cooldownMinutes: 30,
    })
    const other = await open({ alertId: intraday })
    expect(other.find('[aria-label="最短間隔"]').exists()).toBe(true)
    expect(other.text()).toContain('間隔 30 分鐘')
    other.unmount()
  })

  it('switches an untouched price default by the quote it was filled at', async () => {
    fakeBrowser.reset()
    quotes.value = { 'tse:2330': QUOTE }
    const editor = await open({ instrumentId: 'tse:2330' })
    expect(editor.get<HTMLInputElement>('input[type="number"]').element.value).toBe('2285')
    // The quote moves while the editor is open, then the user picks 以下.
    quotes.value = { 'tse:2330': { ...QUOTE, price: 2240 } }
    await flushPromises()
    await editor.findAll('[aria-label="方向"] [role="radio"]')[1]!.trigger('click')
    // One percent below the price now, on a tick: not a bound that already holds.
    expect(editor.get<HTMLInputElement>('input[type="number"]').element.value).toBe('2215')
    expect(editor.text()).not.toContain('目前已經符合')
    editor.unmount()
    quotes.value = { 'tse:2330': QUOTE }
  })

  it('saves every stored condition back unchanged when opened and saved', async () => {
    fakeBrowser.reset()
    const store = useAlerts()
    await store.ready
    for (const template of TEMPLATES) {
      const params = template.param ? [...template.param.options, 2] : [undefined]
      for (const value of SAMPLE_VALUES[template.input?.unit ?? 'none']) {
        for (const param of params) {
          const condition = buildCondition(template, value, param)
          const id = store.add({
            target: { kind: 'instruments', ids: ['tse:2330'] },
            conditions: [condition],
            repeat: 'daily',
            cooldownMinutes: 10,
          })
          const stored = JSON.stringify(store.find(id)!.conditions)
          const editor = await open({ alertId: id })
          await editor.get('form').trigger('submit')
          await flushPromises()
          // The template id names a failure.
          expect({
            template: template.id,
            saved: editor.emitted('back') !== undefined,
            conditions: store.find(id)!.conditions,
            json: JSON.stringify(store.find(id)!.conditions),
          }).toStrictEqual({
            template: template.id,
            saved: true,
            conditions: [condition],
            json: stored,
          })
          editor.unmount()
          store.remove(id)
        }
      }
    }
  }, 60_000)
  it('saves several stored conditions back unchanged when opened and saved', async () => {
    fakeBrowser.reset()
    const store = useAlerts()
    await store.ready
    const combos: AlertCondition[][] = [
      // Price, a K-line condition with a window off the menu, a plain number.
      [
        buildCondition(t('price-above'), 1234.5),
        buildCondition(t('ma-below'), 0.25, 60),
        buildCondition(t('volume-ratio'), 7),
      ],
      // A percentage against its template, a flag, a window not on the menu.
      [
        buildCondition(t('change-up'), -2),
        buildCondition(t('limit-up'), null),
        buildCondition(t('plunge'), 1.5, 2),
      ],
      // Opposite directions of the same entry: a price band.
      [buildCondition(t('price-above'), 2000), buildCondition(t('price-below'), 2400)],
      // Chip conditions together.
      [
        buildCondition(t('foreign-sell-streak'), 4),
        buildCondition(t('trust-buy'), 1500),
        buildCondition(t('margin-down'), 250),
      ],
      // A condition from a newer version, kept as it is.
      [buildCondition(t('rsi-low'), 25, 6), { metric: 'future-metric', op: 'gte', value: 1 }],
    ]
    for (const conditions of combos) {
      const id = store.add({
        target: { kind: 'instruments', ids: ['tse:2330'] },
        conditions,
        repeat: 'daily',
        cooldownMinutes: 10,
      })
      // Background marks compare conditions as JSON (`judgedMark`): key order counts too.
      const stored = JSON.stringify(store.find(id)!.conditions)
      const editor = await open({ alertId: id })
      expect(editor.findAll('input[type="number"]').length).toBe(
        conditions.filter((c) => c.value !== undefined && c.metric !== 'future-metric').length,
      )
      await editor.get('form').trigger('submit')
      await flushPromises()
      expect({
        saved: editor.emitted('back') !== undefined,
        conditions: store.find(id)!.conditions,
        json: JSON.stringify(store.find(id)!.conditions),
      }).toStrictEqual({ saved: true, conditions, json: stored })
      editor.unmount()
      store.remove(id)
    }
  })

  it('adds conditions up to the limit, removes any of them, and saves what is left', async () => {
    fakeBrowser.reset()
    quotes.value = { 'tse:2330': QUOTE }
    const store = useAlerts()
    await store.ready
    const editor = await open({ instrumentId: 'tse:2330' })
    const addButton = () => editor.findAll('button').find((b) => b.text() === '加條件')
    const removeButtons = () => editor.findAll('button[aria-label^="移除第"]')
    // A lone condition cannot be removed.
    expect(removeButtons()).toHaveLength(0)

    await addButton()!.trigger('click')
    // 量比 confirms a price; it does not hold already (no 5-minute history here).
    expect(editor.get<HTMLInputElement>('input[aria-label="量比 ≥ 的數值"]').element.value).toBe(
      '2',
    )
    await addButton()!.trigger('click')
    // 振幅 ≥ 5%: today's is 2.4%.
    expect(editor.get<HTMLInputElement>('input[aria-label="振幅 ≥ 的數值"]').element.value).toBe(
      '5',
    )
    expect(addButton()).toBeUndefined()
    expect(removeButtons()).toHaveLength(3)
    expect(editor.text()).toContain('價格 ≥ 2,285，且 量比 ≥ 2 倍，且 振幅 ≥ 5% 時通知')

    await removeButtons()[1]!.trigger('click')
    expect(addButton()).toBeDefined()
    expect(editor.find('input[aria-label="量比 ≥ 的數值"]').exists()).toBe(false)
    await editor.get('form').trigger('submit')
    expect(store.alerts.value.at(-1)!.conditions).toEqual([
      { metric: 'price', op: 'gte', value: 2285 },
      { metric: 'amplitude', op: 'gte', value: 0.05 },
    ])
    editor.unmount()
  })

  it('switches each condition’s direction on its own', async () => {
    fakeBrowser.reset()
    quotes.value = { 'tse:2330': QUOTE }
    const editor = await open({ instrumentId: 'tse:2330' })
    await editor
      .findAll('button')
      .find((b) => b.text() === '加條件')!
      .trigger('click')
    await editor
      .findAll('button')
      .find((b) => b.text() === '加條件')!
      .trigger('click')
    // Make the second row 漲幅／跌幅, type a number, and switch it to 跌幅.
    const comboboxes = () => editor.findAll('[role="combobox"]')
    expect(comboboxes().map((c) => c.attributes('aria-label'))).toEqual([
      '第 1 個條件',
      '第 2 個條件',
      '第 3 個條件',
    ])
    // Each switch is named by its row; only the price row has one.
    const switches = () => editor.findAll('[role="radiogroup"][aria-label$="方向"]')
    expect(switches().map((s) => s.attributes('aria-label'))).toEqual(['第 1 個條件的方向'])
    await switches()[0]!.findAll('[role="radio"]')[1]!.trigger('click')
    // Row 1: an untouched price default moves to one percent below.
    expect(editor.get<HTMLInputElement>('input[aria-label="價格 ≤ 的數值"]').element.value).toBe(
      '2235',
    )
    // Rows 2 and 3 are as they were.
    expect(editor.get<HTMLInputElement>('input[aria-label="量比 ≥ 的數值"]').element.value).toBe(
      '2',
    )
    expect(editor.get<HTMLInputElement>('input[aria-label="振幅 ≥ 的數值"]').element.value).toBe(
      '5',
    )
    editor.unmount()
  })

  it('keeps a typed number in one row while another row’s default moves', async () => {
    fakeBrowser.reset()
    const store = useAlerts()
    await store.ready
    quotes.value = { 'tse:2330': QUOTE }
    const id = store.add({
      target: { kind: 'instruments', ids: ['tse:2330'] },
      conditions: [
        { metric: 'rsi', op: 'gte', value: 70, params: { period: 14 } },
        { metric: 'change', op: 'gte', value: 0.04 },
      ],
      repeat: 'once',
      cooldownMinutes: 10,
    })
    const editor = await open({ alertId: id })
    const radios = () => editor.findAll('[aria-label$="個條件的方向"] [role="radio"]')
    expect(radios().map((r) => r.text())).toEqual(['以上', '以下', '漲幅', '跌幅'])
    // Stored numbers are not defaults: both keep their number across the switch.
    await radios()[1]!.trigger('click')
    await radios()[3]!.trigger('click')
    expect(editor.get<HTMLInputElement>('input[aria-label="RSI ≤ 的數值"]').element.value).toBe(
      '70',
    )
    expect(editor.get<HTMLInputElement>('input[aria-label="跌幅 ≥ 的數值"]').element.value).toBe(
      '4',
    )
    expect(radios().map((r) => r.attributes('aria-checked'))).toEqual([
      'false',
      'true',
      'false',
      'true',
    ])
    await editor.get('form').trigger('submit')
    expect(store.find(id)!.conditions).toEqual([
      { metric: 'rsi', op: 'lte', value: 70, params: { period: 14 } },
      { metric: 'change', op: 'lte', value: -0.04 },
    ])
    editor.unmount()
  })

  it('offers only what combines with the other conditions', async () => {
    fakeBrowser.reset()
    const store = useAlerts()
    await store.ready
    const options = async (editor: Awaited<ReturnType<typeof open>>, index: number) => {
      await editor.findAll('[role="combobox"]')[index]!.trigger('keydown', { key: 'ArrowDown' })
      await flushPromises()
      const listed = [...document.querySelectorAll('[role="option"]')].map((o) => o.textContent)
      // Read out with the menu's trigger, not as an option.
      const trigger = editor.findAll('[role="combobox"]')[index]!.element
      const described = trigger.getAttribute('aria-describedby')
      const note = described ? (document.getElementById(described)?.textContent ?? null) : null
      await editor.findAll('[role="combobox"]')[index]!.trigger('keydown', { key: 'Escape' })
      await flushPromises()
      return { listed, note }
    }

    const chips = store.add({
      target: { kind: 'instruments', ids: ['tse:2330'] },
      conditions: [
        { metric: 'foreign-streak', op: 'gte', value: 3 },
        { metric: 'trust-net', op: 'gte', value: 100 },
      ],
      repeat: 'once',
      cooldownMinutes: 10,
    })
    const editor = await open({ alertId: chips })
    const beside = await options(editor, 0)
    expect(beside.listed).toContain('投信買超／賣超')
    expect(beside.listed).not.toContain('價格')
    expect(beside.note).toContain('要改用其他條件，先移除其他籌碼條件')
    // A new one stays a chip condition, and the alert can be saved.
    await editor
      .findAll('button')
      .find((b) => b.text() === '加條件')!
      .trigger('click')
    expect(editor.find('input[aria-label="融資增加 ≥ 的數值"]').exists()).toBe(true)
    await editor.get('form').trigger('submit')
    expect(store.find(chips)!.conditions).toHaveLength(3)
    editor.unmount()

    // Alone, a condition may be anything.
    const single = store.add({
      target: { kind: 'instruments', ids: ['tse:2330'] },
      conditions: [{ metric: 'foreign-streak', op: 'gte', value: 3 }],
      repeat: 'once',
      cooldownMinutes: 10,
    })
    const alone = await open({ alertId: single })
    const all = await options(alone, 0)
    expect(all.listed).toContain('價格')
    expect(all.note).toBeNull()
    alone.unmount()
  })
  it('puts a removed condition back from the toast only if it still combines', async () => {
    fakeBrowser.reset()
    quotes.value = { 'tse:2330': QUOTE }
    const editor = await open({ instrumentId: 'tse:2330' })
    const button = (text: string) => editor.findAll('button').find((b) => b.text() === text)
    const fields = () =>
      editor.findAll('input[type="number"]').map((f) => f.attributes('aria-label'))
    await button('加條件')!.trigger('click')
    await editor.get('button[aria-label="移除第 2 個條件"]').trigger('click')
    expect(currentToast.value?.message).toBe('已移除條件')
    currentToast.value!.action!.run()
    await flushPromises()
    expect(fields()).toEqual(['價格 ≥ 的數值', '量比 ≥ 的數值'])

    // Removed again, and the first row turned into a chip condition: 量比 no longer fits.
    await editor.get('button[aria-label="移除第 2 個條件"]').trigger('click')
    const undo = currentToast.value!.action!
    await editor.get('[role="combobox"]').trigger('keydown', { key: 'ArrowDown' })
    await flushPromises()
    const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (o) => o.textContent === '外資連買／連賣',
    )!
    option.click()
    await flushPromises()
    expect(fields()).toEqual(['外資連買 ≥ 的數值'])
    undo.run()
    await flushPromises()
    expect(fields()).toEqual(['外資連買 ≥ 的數值'])
    expect(currentToast.value?.tone).toBe('warning')
    editor.unmount()
  })

  it('judges chip conditions only on one data date, as the background does', async () => {
    fakeBrowser.reset()
    quotes.value = { 'tse:2330': QUOTE }
    // Foreign buying is out for 12/7; the margin balance is still at 12/4.
    chipData.institutional.value = {
      'tse:2330': { date: ['2026-12-04', '2026-12-07'], foreign: [200, 5000], trust: [0, 0] },
    }
    chipData.margin.value = {
      'tse:2330': { date: ['2026-12-03', '2026-12-04'], balance: [1500, 1000] },
    }
    const store = useAlerts()
    await store.ready
    const id = store.add({
      target: { kind: 'instruments', ids: ['tse:2330'] },
      conditions: [buildCondition(t('foreign-buy'), 1000), buildCondition(t('margin-down'), 100)],
      repeat: 'once',
      cooldownMinutes: 10,
    })
    const editor = await open({ alertId: id })
    expect(editor.text()).not.toContain('已經符合')
    expect(editor.text()).toContain('法人與融資的資料日不同，等資料到齊後一起判斷：台積電 2330')

    // The margin data catches up to 12/7 and holds too.
    chipData.margin.value = {
      'tse:2330': { date: ['2026-12-04', '2026-12-07'], balance: [1000, 800] },
    }
    await flushPromises()
    expect(editor.text()).toContain('最近一個資料日已經符合')
    expect(editor.text()).not.toContain('資料日不同')
    editor.unmount()
    chipData.institutional.value = {}
    chipData.margin.value = {}
  })

  it('undoes the removal of a condition it does not know only beside conditions it combines with', async () => {
    fakeBrowser.reset()
    quotes.value = { 'tse:2330': QUOTE }
    const store = useAlerts()
    await store.ready
    // The store outlives `fakeBrowser.reset()`: earlier tests' alerts would count as duplicates.
    for (const alert of store.alerts.value.slice()) store.remove(alert.id)
    // From a newer version: judged as an in-session condition (`canCombine`).
    const future = { metric: 'future-metric', op: 'gte', value: 1 } as const
    const id = store.add({
      target: { kind: 'instruments', ids: ['tse:2330'] },
      conditions: [buildCondition(t('price-above'), 2000), future],
      repeat: 'once',
      cooldownMinutes: 10,
    })
    const editor = await open({ alertId: id })
    await editor.get('button[aria-label="移除第 2 個條件"]').trigger('click')
    const undo = currentToast.value!.action!
    await editor.get('[role="combobox"]').trigger('keydown', { key: 'ArrowDown' })
    await flushPromises()
    ;[...document.querySelectorAll<HTMLElement>('[role="option"]')]
      .find((o) => o.textContent === '外資連買／連賣')!
      .click()
    await flushPromises()
    undo.run()
    await flushPromises()
    expect(currentToast.value?.tone).toBe('warning')
    await editor.get('form').trigger('submit')
    await flushPromises()
    // Saved without the unknown condition, rather than refused by the store.
    expect(editor.emitted('back')).toBeTruthy()
    expect(store.find(id)!.conditions.map((c) => c.metric)).toEqual(['foreign-streak'])
    editor.unmount()
  })

  it('drops a later condition the new targets do not take, rather than blank it', async () => {
    fakeBrowser.reset()
    quotes.value = { 'tse:2330': QUOTE }
    const store = useAlerts()
    await store.ready
    for (const alert of store.alerts.value.slice()) store.remove(alert.id)
    const id = store.add({
      target: { kind: 'instruments', ids: ['tse:2330'] },
      conditions: [buildCondition(t('foreign-buy'), 1000), buildCondition(t('margin-down'), 100)],
      repeat: 'once',
      cooldownMinutes: 10,
    })
    const editor = await open({ alertId: id })
    // Futures have no chip data: neither condition applies any more.
    editor.findComponent(TargetPicker).vm.$emit('update:ids', ['tse:2330', 'fut:WTX&'])
    await flushPromises()
    const fields = editor.findAll('input[type="number"]').map((f) => f.attributes('aria-label'))
    expect(fields).toEqual(['價格 ≥ 的數值'])
    expect(currentToast.value).toMatchObject({
      tone: 'warning',
      message: '移除了不適用於這些商品的條件',
    })
    editor.unmount()
  })

  describe('US extended hours (ADR 0016)', () => {
    const AAPL: Quote = { ...QUOTE, id: 'us:AAPL', name: 'Apple', price: 200, prevClose: 198 }

    it('is offered for US stocks only, off by default', async () => {
      fakeBrowser.reset()
      quotes.value = { 'tse:2330': QUOTE, 'us:AAPL': AAPL }
      const tw = await open({ instrumentId: 'tse:2330' })
      expect(sessions(tw)).toHaveLength(0)
      tw.unmount()

      const us = await open({ instrumentId: 'us:AAPL' })
      expect(sessions(us).map((b) => b.attributes('aria-checked'))).toEqual(['true', 'false'])
      us.unmount()
    })

    it('asks for Nasdaq access on the click, and saves the option once granted', async () => {
      fakeBrowser.reset()
      quotes.value = { 'tse:2330': QUOTE, 'us:AAPL': AAPL }
      Object.assign(nasdaq, { answer: false, requests: 0 })
      nasdaq.granted.value = false
      const store = useAlerts()
      await store.ready

      const editor = await open({ instrumentId: 'us:AAPL' })
      await sessions(editor)[1]!.trigger('click')
      await flushPromises()
      // Turned down: stays off.
      expect(nasdaq.requests).toBe(1)
      expect(sessions(editor)[1]!.attributes('aria-checked')).toBe('false')

      nasdaq.answer = true
      await sessions(editor)[1]!.trigger('click')
      await flushPromises()
      expect(sessions(editor)[1]!.attributes('aria-checked')).toBe('true')
      expect(editor.text()).toContain('（含盤前、盤後與夜間）')
      await editor.get('form').trigger('submit')
      expect(store.alerts.value.at(-1)).toMatchObject({ extendedHours: true })
      editor.unmount()

      // Opened again it shows the option; turned off, the saved alert drops it.
      const id = store.alerts.value.at(-1)!.id
      const edited = await open({ alertId: id })
      expect(sessions(edited)[1]!.attributes('aria-checked')).toBe('true')
      await sessions(edited)[0]!.trigger('click')
      await edited.get('form').trigger('submit')
      expect(store.find(id)).not.toHaveProperty('extendedHours')
      edited.unmount()
    })

    it('cannot include extended hours with a condition only the regular session has', async () => {
      fakeBrowser.reset()
      quotes.value = { 'tse:2330': QUOTE, 'us:AAPL': AAPL }
      nasdaq.granted.value = true
      const store = useAlerts()
      await store.ready
      const id = store.add({
        target: { kind: 'instruments', ids: ['us:AAPL'] },
        conditions: [{ metric: 'volume', op: 'gte', value: 1000 }],
        repeat: 'once',
        cooldownMinutes: 10,
        extendedHours: true,
      })
      const edited = await open({ alertId: id })
      expect(sessions(edited)[1]!.attributes('disabled')).toBeDefined()
      expect(edited.text()).toContain('延長時段只判斷價格與漲跌幅')
      await edited.get('form').trigger('submit')
      expect(store.find(id)).not.toHaveProperty('extendedHours')
      edited.unmount()
    })
  })
})

const price = (value: number) => ({
  target: { kind: 'instruments' as const, ids: ['tse:2330' as const] },
  conditions: [buildCondition(t('price-above'), value)],
  repeat: 'once' as const,
  cooldownMinutes: 10,
})
const priceOf = (wrapper: Awaited<ReturnType<typeof open>>) =>
  wrapper.get<HTMLInputElement>('input[aria-label="價格 ≥ 的數值"]')
async function start() {
  fakeBrowser.reset()
  quotes.value = { 'tse:2330': QUOTE }
  const store = useAlerts()
  await store.ready
  for (const alert of store.alerts.value.slice()) store.remove(alert.id)
  const memory = { scroll: 0, state: new Map<string, unknown>() }
  const provide = { [PAGE_MEMORY as symbol]: () => memory }
  const arrive = async (props: { alertId?: string; instrumentId?: 'tse:2330' }) => {
    const wrapper = mount(AlertEditor, { props, attachTo: document.body, global: { provide } })
    await flushPromises()
    return wrapper
  }
  return { store, arrive }
}

describe('AlertEditor: come back to', () => {
  it('is as far as it was filled in, and starts over after saving', async () => {
    const { store, arrive } = await start()
    const first = await arrive({ instrumentId: 'tse:2330' })
    await priceOf(first).setValue('2500')
    first.unmount()
    const again = await arrive({ instrumentId: 'tse:2330' })
    expect(priceOf(again).element.value).toBe('2500')
    await again.get('form').trigger('submit')
    expect(store.alerts.value).toHaveLength(1)
    again.unmount()
    const anew = await arrive({ instrumentId: 'tse:2330' })
    expect(priceOf(anew).element.value).toBe('2285')
    anew.unmount()
  })

  it('shows the alert as it is now when that was changed meanwhile, not what it was', async () => {
    const { store, arrive } = await start()
    const id = store.add(price(2400))
    const first = await arrive({ alertId: id })
    first.unmount()
    store.update(id, price(2600))
    const again = await arrive({ alertId: id })
    expect(priceOf(again).element.value).toBe('2600')
    again.unmount()
  })

  it('does not bring a deleted alert back', async () => {
    const { store, arrive } = await start()
    const id = store.add(price(2400))
    const first = await arrive({ alertId: id })
    first.unmount()
    store.remove(id)
    const again = await arrive({ alertId: id })
    expect(again.find('input[aria-label="價格 ≥ 的數值"]').element).toHaveProperty('value', '')
    await again.get('form').trigger('submit')
    expect(store.alerts.value).toHaveLength(0)
    again.unmount()
  })
})
