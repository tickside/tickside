// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref, shallowRef, toValue, type MaybeRefOrGetter } from 'vue'

import { NO_STAGES } from '@/queries/screen'
import type * as ScreenQuery from '@/queries/screen'
import type { Screening, ScreenWish } from '@/queries/screen'
import { useUi } from '@/stores/ui'
import { currentToast } from '@/ui/toast/toast'

import type { ScreenCondition } from './screen-conditions'
import ScreenConditionsPage from './ScreenConditionsPage.vue'

/** Of each condition by itself; none for those whose days are missing. */
const alone = ref<Record<string, number>>({})
const fewer = ref(0)
const counting = vi.fn<(one: ScreenCondition) => number | null | undefined>()
const result = shallowRef<Screening>()
let asked: () => ScreenWish
const failed = ref<{ venue: 'tse' | 'otc'; error: Error }[]>([])
const exchangeSeconds = ref<number | null>(null)
const offered = ref<('tse' | 'otc')[]>([])
/** What is told of companies: on its way, and what did not come. */
const [companiesLoading, companiesFailed] = [ref(new Set<string>()), ref(new Set<string>())]
const sheets = {
  loading: ref(new Set<string>()),
  failed: ref(new Set<string>()),
  offered: ref(new Set<string>()),
  progress: ref<{ sheet: 'institutional'; saved: number; need: number }[]>([]),
  seconds: ref(0),
  error: ref<unknown>(null),
  agree: vi.fn<() => void>(),
  latestOf: (): string | null => null,
}
const [fetchFromExchange, retry] = [vi.fn<() => void>(), vi.fn<() => void>()]
vi.mock('@/queries/screen', async (original) => ({
  ...(await original<typeof ScreenQuery>()),
  useScreen: (wish: MaybeRefOrGetter<ScreenWish>) => {
    asked = () => toValue(wish)
    const none = ref(null)
    return {
      // As many as there are conditions, to see it follow.
      result: computed(() => ({
        ...result.value!,
        rows: Array.from(
          { length: Math.max(0, 100 - fewer.value - asked().conditions.length) },
          () => ({}),
        ),
      })),
      countOf: counting,
      industryNames: ref(new Set(['水泥工業', '半導體業'])),
      industriesError: none,
      barsOf: () => null,
      patternCounts: ref(new Map()),
      fetching: none,
      days: ref(140),
      daysNeeded: ref(140),
      filling: ref([]),
      complete: ref(true),
      failed,
      exchangeSeconds,
      offered,
      fetchFromExchange,
      retry,
      unadjusted: ref(false),
      awaitingIndustries: ref(false),
      awaitingData: ref(false),
      awaitingSheets: ref(null),
      sheets,
      companiesLoading,
      companiesFailed,
      companiesLatest: ref({ valuation: null, report: null, sales: null }),
    }
  },
}))
vi.mock('@/queries/known-names', () => ({
  useKnownNames: () => ({
    nameOf: () => undefined,
    directory: { isPlaceholderData: ref(false), isFetching: ref(false) },
  }),
}))

const active = { feature: 'average-volume', slots: { lots: 500, days: 5 } }
const average = (days: number) => ({ feature: 'above-ma', slots: { days } })
const candle = (feature: string, within: number) => ({ feature, slots: { within } })
let page: VueWrapper
async function show(conditions: ScreenCondition[]) {
  const ui = useUi()
  await ui.ready
  ui.set('screenShape', { kind: 'any', pattern: null, points: null, snapped: false, like: null })
  ui.set('screenConditions', conditions)
  ui.set('screenIndustries', null)
  ui.set('twMarket', null)
  page = mount(ScreenConditionsPage, { attachTo: document.body })
  await flushPromises()
  return ui
}
const kept = () => useUi().state.value.screenConditions
const text = () => page.text().replace(/\s+/g, ' ')
/** By its name for screen readers, or by what it reads. */
const button = (name: string) =>
  page
    .findAll('button')
    .find((one) => one.attributes('aria-label') === name || one.text().replace(/\s+/g, '') === name)
const press = async (name: string) => {
  const one = button(name)
  if (!one) throw new Error(`no button ${name}`)
  one.element.focus()
  await one.trigger('click')
  await flushPromises()
}
const go = async (name: string) => {
  const one = page.findAll('[role=radio]').find((own) => own.text().startsWith(name))!
  await one.trigger('click')
  await flushPromises()
}
const row = (key: string) => page.get(`[data-row="${key}"]`)
/** 必要 or 加分, of one that is picked. */
const role = (key: string) => row(key).find('button:not([role])')
const pending = (key: string) => row(key).find('.animate-pulse').exists()
const inputs = (key: string) => row(key).findAll('input')
const order = () => page.findAll('[data-row]').map((one) => one.attributes('data-row'))
const box = (name: string) =>
  page.findAll<HTMLElement>('[role=checkbox]').find((one) => one.get('.truncate').text() === name)
const tick = async (name: string) => {
  const one = box(name)
  if (!one) throw new Error(`no condition ${name}`)
  one.element.focus()
  await one.trigger('click')
  await flushPromises()
}
const ticked = () =>
  page.findAll('[role=checkbox][aria-checked=true]').map((one) => one.get('.truncate').text())
const undo = async () => {
  currentToast.value!.action!.run()
  await flushPromises()
}
async function type(input: ReturnType<typeof inputs>[number], value: string) {
  input.element.focus()
  input.element.value = value
  await input.trigger('change')
  await flushPromises()
}

beforeEach(() => {
  fewer.value = 0
  failed.value = []
  exchangeSeconds.value = null
  companiesLoading.value = new Set()
  companiesFailed.value = new Set()
  alone.value = { 'above-ma 20': 443, 'below-ma 20': 628, 'candle-doji 1': 58, 'candle-doji 3': 90 }
  counting.mockImplementation(
    ({ feature, slots }) => alone.value[`${feature} ${Object.values(slots)[0]}`] ?? null,
  )
  result.value = {
    date: '2026-12-28',
    rows: [],
    closest: false,
    total: 1000,
    unknown: 0,
    alone: [],
    stages: NO_STAGES,
    without: [],
    industries: [{ name: '半導體業', count: 84 }],
  }
})
afterEach(() => page.unmount())

describe('a condition', () => {
  it('is a name and how many it has, and shows its numbers once picked', async () => {
    await show([])
    await go('均線')
    expect(page.findAll('input')).toHaveLength(0)
    expect(box('在月線之上')!.text().replace(/\s+/g, '')).toBe('在月線之上443檔')
    await tick('在月線之上')
    expect(kept()).toEqual([average(20)])
    expect(row('above-ma:0').text().replace(/\s+/g, '')).toBe('在月線之上443檔必要收盤在日均線之上')
    expect(page.findAll('input')).toHaveLength(1)
    expect(text()).toContain('99 檔符合條件')
    await tick('在月線之上')
    expect(kept()).toEqual([])
    expect(page.findAll('input')).toHaveLength(0)
  })

  it('has numbers of its own, whatever else is picked', async () => {
    await show([])
    await go('K 棒')
    await tick('長紅')
    await tick('十字線')
    await type(inputs('candle-doji:0')[0]!, '3')
    expect(kept()).toEqual([candle('candle-long-up', 1), candle('candle-doji', 3)])
    expect(box('十字線')!.text()).toContain('90 檔')
  })

  it('goes by its numbers in name and count, in its place', async () => {
    await show([average(60)])
    await go('均線')
    const before = order()
    await type(inputs('above-ma:1')[0]!, '20')
    expect(ticked()).toEqual(['在月線之上'])
    expect(order()).toEqual(before)
    // Beyond what can be asked: what is used instead.
    await type(inputs('above-ma:1')[0]!, '9999')
    expect(inputs('above-ma:1')[0]!.element.value).toBe('240')
    expect(ticked()).toEqual(['在年線之上'])
    expect(order()).toEqual(before)
    // Where the catalogue has it, once this list has been left.
    await type(inputs('above-ma:1')[0]!, '20')
    await go('價格')
    await go('均線')
    expect(order()).toEqual(before)
    expect(row('above-ma:0').find('[aria-checked=true]').exists()).toBe(true)
    expect(ticked()).toEqual(['在月線之上'])
  })

  it('says why there is no count', async () => {
    await show([])
    await go('均線')
    expect(box('在季線之上')!.text()).toContain('選了才算')
    await tick('在季線之上')
    expect(box('在季線之上')!.text()).toContain('資料不足')
  })

  it('takes back on Esc what was typed', async () => {
    await show([active])
    const lots = inputs('average-volume:0')[1]!
    lots.element.focus()
    lots.element.value = '900'
    await lots.trigger('keydown', { key: 'Escape' })
    // What a browser does as the field is left, if it still reads differently.
    if (lots.element.value !== '500') await lots.trigger('change')
    expect(lots.element.value).toBe('500')
    expect(kept()).toEqual([active])
  })

  it('is as it was to begin with after letting go, and 復原 brings back what was typed', async () => {
    await show([average(60)])
    await go('均線')
    await type(inputs('above-ma:1')[0]!, '100')
    await tick('在 100 日線之上')
    expect(kept()).toEqual([])
    expect(box('在季線之上')).toBeDefined()
    // Also where it was picked again first, which has only the numbers it began with.
    await tick('在季線之上')
    await undo()
    expect(kept()).toEqual(expect.arrayContaining([average(100)]))
    await go('成交量')
    await tick('爆量')
    const surge = kept()!.find(({ feature }) => feature === 'volume-surge')!
    await type(inputs('volume-surge:0')[1]!, '4')
    await tick('爆量')
    await tick('爆量')
    expect(kept()).toContainEqual(surge)
    await undo()
    expect(kept()!.filter(({ feature }) => feature === 'volume-surge')).toEqual([
      { ...surge, slots: { ...surge.slots, times: 4 } },
    ])
  })

  it('can be added at another length, and is gone once let go', async () => {
    await show([average(20)])
    await go('均線')
    const before = order()
    await press('在其他均線之上')
    expect(kept()).toEqual([average(20), average(10)])
    const input = inputs('above-ma:2')[0]!
    expect(document.activeElement).toBe(input.element)
    await type(input, '8')
    expect(kept()).toEqual([average(20), average(8)])
    await tick('在 8 日線之上')
    expect(kept()).toEqual([average(20)])
    expect(order()).toEqual(before)
    // The keyboard goes on from the one that took its place.
    expect(document.activeElement?.getAttribute('role')).toBe('checkbox')
  })
})

describe('加分', () => {
  it('is the other thing one picked can be, and keeps no stock out', async () => {
    await show([active])
    await go('均線')
    // Nothing more in a row that is not picked.
    expect(role('above-ma:0').exists()).toBe(false)
    await tick('在月線之上')
    expect(role('above-ma:0').text()).toBe('必要')
    expect(text()).toContain('98 檔符合條件')
    // Said on 已選 while there is none, and no longer than that.
    await go('已選')
    expect(text()).toContain('按「必要」可改成加分')
    await press('在月線之上：必要，改成加分')
    expect(role('above-ma:0').text()).toBe('加分')
    expect(text()).toContain('99 檔符合條件')
    expect(text()).not.toContain('按「必要」')
    expect(text()).toContain('上市，2 個條件，加分多的排前面')
    expect(kept()).toContainEqual({ ...average(20), bonus: true })
    // The keyboard is where it was, to change it back.
    expect(document.activeElement).toBe(role('above-ma:0').element)
    await press('在月線之上：加分，改成必要')
    expect(role('above-ma:0').text()).toBe('必要')
    expect(asked().conditions).toHaveLength(2)
  })

  it('stays with other numbers, and does not claim an order that is not used', async () => {
    const ui = await show([{ ...average(60), bonus: true }])
    await type(inputs('above-ma:1')[0]!, '100')
    expect(kept()).toEqual([{ ...average(100), bonus: true }])
    expect(role('above-ma:1').attributes('aria-label')).toBe('在 100 日線之上：加分，改成必要')
    ui.set('screenSort', 'turnover')
    await flushPromises()
    expect(text()).toContain('上市，1 個條件，現在照成交值排')
    ui.set('screenSort', null)
  })
})

describe('nothing found', () => {
  it('names the one to let go of, and does', async () => {
    fewer.value = 100
    result.value = { ...result.value!, without: [0, 41] }
    await show([average(20), active])
    expect(text()).toContain('0 檔符合條件')
    await press('拿掉「成交熱絡」會有41檔')
    expect(document.activeElement).not.toBe(document.body)
    expect(kept()).toEqual([average(20)])
    await undo()
    expect(kept()).toEqual([average(20), active])
  })
})

describe('已選', () => {
  it('opens with what is picked, and says what else there is', async () => {
    await show([average(20), active])
    expect(order()).toEqual(['above-ma:0', 'average-volume:0'])
    await press(
      page
        .findAll('button')
        .find((one) => one.text().includes('KD 黃金交叉'))!
        .text()
        .replace(/\s+/g, ''),
    )
    expect(page.find('[data-row="kd-golden:0"]').exists()).toBe(true)
  })

  it('puts one back beside what was picked after coming here again', async () => {
    await show([average(100), active])
    await tick('在 100 日線之上')
    const { run } = currentToast.value!.action!
    page.unmount()
    page = mount(ScreenConditionsPage, { attachTo: document.body })
    await go('指標')
    await tick('KD 黃金交叉')
    run()
    await flushPromises()
    expect(
      kept()!
        .map(({ feature }) => feature)
        .toSorted(),
    ).toEqual(['above-ma', 'average-volume', 'kd-golden'])
  })

  it('leaves one let go in its place, to be picked again', async () => {
    await show([average(20), active])
    await tick('在月線之上')
    expect(kept()).toEqual([active])
    expect(ticked()).toEqual(['成交熱絡'])
    await tick('在月線之上')
    expect(kept()).toEqual([average(20), active])
  })

  it('is emptied at once, the industry too, and filled again by 復原', async () => {
    const ui = await show([average(20), active])
    ui.set('screenIndustries', ['半導體業'])
    await flushPromises()
    expect(text()).toContain('上市，3 個條件')
    await press('全部清掉')
    expect(kept()).toEqual([])
    expect(asked().industries).toEqual([])
    expect(page.findAll('[data-row]')).toHaveLength(0)
    expect(text()).toContain('沒有其他條件')
    expect(button('全部清掉')).toBeUndefined()
    // Beside what has been picked since.
    await go('指標')
    await tick('KD 黃金交叉')
    await undo()
    expect(kept()).toHaveLength(3)
    expect(kept()).toEqual(
      expect.arrayContaining([
        average(20),
        active,
        expect.objectContaining({ feature: 'kd-golden' }),
      ]),
    )
    expect(asked().industries).toEqual(['半導體業'])
  })
})

it('narrows to a market and to any of several industries, and lets go of them', async () => {
  await show([])
  await page
    .findAll('[role=radio]')
    .find((one) => one.text() === '上櫃')!
    .trigger('click')
  await press('全部產業')
  await tick('半導體')
  expect(asked()).toMatchObject({ market: 'otc', industries: ['半導體業'] })
  expect(box('半導體')!.text()).toContain('84 檔')
  await tick('水泥')
  expect(asked().industries).toEqual(['半導體業', '水泥工業'])
  // However many, they are one thing asked for.
  expect(text()).toContain('上櫃，1 個條件')
  await go('已選')
  expect(text()).toContain('半導體、水泥')
  await go('產業')
  await tick('半導體')
  expect(asked().industries).toEqual(['水泥工業'])
  await press('電子全選')
  expect(asked().industries).toEqual(['水泥工業', '半導體業'])
  await press('電子取消全選')
  expect(asked().industries).toEqual(['水泥工業'])
  await go('已選')
  await press('改回全部產業')
  expect(asked().industries).toEqual([])
})

it('goes back from its head and from what is found', async () => {
  await show([])
  await press('返回')
  await press('看結果')
  expect(page.emitted('back')).toHaveLength(2)
})

it('counts a few at a time, all of them in the end', async () => {
  let now = 0
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => now)
  // Slower than a step has time for.
  counting.mockImplementation(() => ((now += 20), 7))
  await show([])
  counting.mockClear()
  await go('均線')
  // Not all ten before anything is on screen.
  expect(counting.mock.calls.length).toBeLessThan(5)
  await vi.waitFor(() => expect(box('均線空頭排列')!.text()).toMatch(/7 檔$/))
  // And no further once it is left.
  await go('價格')
  page.unmount()
  counting.mockClear()
  await new Promise((done) => setTimeout(done, 30))
  expect(counting).not.toHaveBeenCalled()
  page = mount(ScreenConditionsPage, { attachTo: document.body })
  clock.mockRestore()
})

describe('what takes more than closes', () => {
  const growth = { feature: 'eps-growth', slots: { value: 0.2 } }

  it('is waited for in each row that takes it, and said where no row moves for it', async () => {
    counting.mockReturnValue(undefined)
    companiesLoading.value = new Set(['earnings'])
    await show([average(20), growth])
    expect(pending('eps-growth:0')).toBe(true)
    // Closes are all this one takes.
    expect(pending('above-ma:0')).toBe(false)
    expect(page.get('header').text()).toContain('正在載入 EPS')
    expect(page.get('[role=group]').text()).not.toContain('正在載入')
    counting.mockReturnValue(840)
    companiesLoading.value = new Set()
    await flushPromises()
    expect(pending('eps-growth:0')).toBe(false)
    expect(row('eps-growth:0').text()).toContain('840 檔')
    expect(page.get('header').text()).not.toContain('正在載入')
  })

  it('is not told as no stocks when it did not come', async () => {
    fewer.value = 100
    counting.mockReturnValue(undefined)
    companiesFailed.value = new Set(['earnings'])
    await show([average(20), growth])
    expect(row('eps-growth:0').text()).toContain('—')
    expect(row('above-ma:0').text()).not.toContain('—')
    expect(text()).toContain('看不出哪些股票符合條件')
    expect(text()).not.toMatch(/0 檔|拿掉/)
    // Only a bonus: what the others find is found.
    await press('EPS 成長：必要，改成加分')
    expect(text()).toContain('0 檔符合條件')
  })

  it('says what one without numbers means', async () => {
    await show([{ feature: 'eps-turned', slots: {} }])
    expect(row('eps-turned:0').get('p').text()).toBe('最近四季合計賺錢，前四季合計是虧損')
    expect(row('eps-turned:0').get('[role=checkbox]').attributes('aria-controls')).toBe(
      row('eps-turned:0').get('p').attributes('id'),
    )
  })
})

describe('when there are no closes to count in', () => {
  beforeEach(() => {
    counting.mockReturnValue(undefined)
    result.value = { ...result.value!, date: null }
  })

  it('says what failed and tries again, and counts nothing as none', async () => {
    failed.value = [{ venue: 'tse', error: new Error('down') }]
    await show([average(20)])
    expect(text()).toContain('上市的收盤沒有更新')
    expect(text()).toContain('還沒有收盤資料')
    expect(text()).not.toMatch(/\d 檔/)
    await page
      .findAll('button')
      .find((one) => one.text().includes('重試'))!
      .trigger('click')
    expect(retry).toHaveBeenCalledOnce()
  })

  it('offers to go to the exchanges', async () => {
    failed.value = [{ venue: 'tse', error: new Error('down') }]
    exchangeSeconds.value = 325
    await show([])
    expect(text()).toContain('可以改從交易所下載')
    expect(text()).not.toContain('沒有更新')
    await press('從交易所下載')
    expect(fetchFromExchange).toHaveBeenCalledOnce()
  })

  it('does not go on showing how many there are on the other exchange', async () => {
    counting.mockReturnValue(3)
    const ui = await show([average(20)])
    expect(row('above-ma:0').text()).toContain('3 檔')
    counting.mockReturnValue(undefined)
    ui.set('twMarket', 'otc')
    await flushPromises()
    expect(row('above-ma:0').text()).not.toContain('檔')
  })
})
