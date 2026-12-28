// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref, shallowRef, toValue, type MaybeRefOrGetter } from 'vue'

import type * as ScreenQuery from '@/queries/screen'
import type { Screening, ScreenWish } from '@/queries/screen'
import { useUi } from '@/stores/ui'
import { currentToast } from '@/ui/toast/toast'

import type { ScreenCondition } from './screen-conditions'
import ScreenConditionsPage from './ScreenConditionsPage.vue'

/** Of each condition by itself; none for those whose days are missing. */
const alone = ref<Record<string, number>>({})
const fewer = ref(0)
const counting = vi.fn<(one: ScreenCondition) => number | null>()
const result = shallowRef<Screening>()
let asked: () => ScreenWish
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
      failed: ref([]),
      unadjusted: ref(false),
      awaitingIndustries: ref(false),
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
  ui.set('screenIndustry', null)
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
const inputs = (key: string) => row(key).findAll('input')
const side = (name: string) =>
  row('above-ma:1')
    .findAll('button')
    .find((one) => one.text().startsWith(name))!
const order = () => page.findAll('[data-row]').map((one) => one.attributes('data-row'))
const pressed = (key: string) =>
  row(key)
    .findAll('[aria-pressed=true]')
    .map((one) => one.get('span').text())
async function type(input: ReturnType<typeof inputs>[number], value: string) {
  input.element.focus()
  input.element.value = value
  await input.trigger('change')
  await flushPromises()
}

beforeEach(() => {
  fewer.value = 0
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
    without: [],
    industries: [{ name: '半導體業', count: 84 }],
  }
})
afterEach(() => page.unmount())

describe('a row', () => {
  it('has both sides with how many each has by itself, and a press picks one', async () => {
    await show([])
    await go('均線')
    expect(row('above-ma:0').text().replace(/\s+/g, '')).toBe('收盤在日均線之上443之下628')
    await press('之下：在月線之下，628 檔')
    expect(kept()).toEqual([{ feature: 'below-ma', slots: { days: 20 } }])
    expect(pressed('above-ma:0')).toEqual(['之下'])
    expect(text()).toContain('99 檔符合條件')
    // The other side instead of it, and the same once more for neither.
    await press('之上：在月線之上，443 檔')
    expect(kept()).toEqual([average(20)])
    await press('之上：在月線之上，443 檔')
    expect(kept()).toEqual([])
    expect(text()).toContain('100 檔有成交')
  })

  it('is put to use by typing in it, without moving', async () => {
    await show([])
    await go('均線')
    const before = order()
    await type(inputs('above-ma:1')[0]!, '100')
    expect(kept()).toEqual([average(100)])
    expect(pressed('above-ma:1')).toEqual(['之上'])
    expect(order()).toEqual(before)
    // Beyond what can be asked: what is used instead.
    await type(inputs('above-ma:1')[0]!, '9999')
    expect(inputs('above-ma:1')[0]!.element.value).toBe('240')
  })

  it('stays picked by a press on the side that typing has just picked', async () => {
    await show([])
    await go('均線')
    // As a browser sends them: the press leaves the field, which then says that it changed.
    const typeThenPress = async (days: string, name: string) => {
      const input = inputs('above-ma:1')[0]!
      input.element.value = days
      await side(name).trigger('pointerdown')
      await input.trigger('change')
      await side(name).trigger('click')
    }
    await typeThenPress('100', '之上')
    expect(kept()).toEqual([average(100)])
    await side('之上').trigger('pointerdown')
    await side('之上').trigger('click')
    expect(kept()).toEqual([])
    await typeThenPress('120', '之下')
    expect(kept()).toEqual([{ feature: 'below-ma', slots: { days: 120 } }])
    // Typed anew where it was picked already: the press lets go of it.
    await typeThenPress('130', '之下')
    expect(kept()).toEqual([])
  })

  it('takes back on Esc what was typed', async () => {
    await show([active])
    await go('成交量')
    const lots = inputs('average-volume:0')[1]!
    lots.element.focus()
    lots.element.value = '900'
    await lots.trigger('keydown', { key: 'Escape' })
    // What a browser does as the field is left, if it still reads differently.
    if (lots.element.value !== '500') await lots.trigger('change')
    expect(lots.element.value).toBe('500')
    expect(kept()).toEqual([active])
  })

  it('takes over from another that asks for the same', async () => {
    await show([average(20), average(60)])
    await go('均線')
    await type(inputs('above-ma:1')[0]!, '20')
    expect(kept()).toEqual([average(20)])
    expect(pressed('above-ma:0')).toEqual([])
    expect(pressed('above-ma:1')).toEqual(['之上'])
  })

  it('can be had once more, ready to be typed in', async () => {
    await show([average(20), average(60)])
    await go('均線')
    const more = page
      .findAll('button')
      .filter((one) => one.text().includes('再加一條'))
      .at(-1)!
    await more.trigger('click')
    await flushPromises()
    const input = inputs('above-ma:2')[0]!
    expect(document.activeElement).toBe(input.element)
    expect(kept()).toHaveLength(2)
    await type(input, '5')
    expect(kept()).toEqual([average(20), average(60), average(5)])
  })
})

describe('candlesticks', () => {
  it('share one number, and count anew with it', async () => {
    await show([])
    await go('K 棒')
    expect(page.findAll('input')).toHaveLength(1)
    await type(page.findAll('input')[0]!, '3')
    expect(kept()).toEqual([])
    await press('十字線90')
    expect(kept()).toEqual([{ feature: 'candle-doji', slots: { within: 3 } }])
    await type(page.findAll('input')[0]!, '1')
    expect(kept()).toEqual([{ feature: 'candle-doji', slots: { within: 1 } }])
  })

  it('that were kept with a number each go by the one on screen', async () => {
    await show([candle('candle-long-up', 1), candle('candle-doji', 5)])
    expect(asked().conditions).toEqual([candle('candle-long-up', 1), candle('candle-doji', 1)])
    await press('長紅–')
    await type(page.findAll('input')[0]!, '3')
    currentToast.value?.action?.run()
    await press('長紅–')
    expect(kept()).toEqual([candle('candle-long-up', 3), candle('candle-doji', 3)])
  })
})

describe('nothing found', () => {
  it('names the one to let go of, and does', async () => {
    fewer.value = 100
    result.value = { ...result.value!, without: [0, 41] }
    await show([average(20), active])
    expect(text()).toContain('0 檔符合條件')
    await press('拿掉「成交熱絡」會有41檔')
    expect(kept()).toEqual([average(20)])
    currentToast.value!.action!.run()
    await flushPromises()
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

  it('takes one out for good with ×, and the keyboard to the next', async () => {
    await show([average(20), active])
    await press('移除「在月線之上」')
    expect(kept()).toEqual([active])
    expect(page.find('[data-row="above-ma:0"]').exists()).toBe(false)
    expect(document.activeElement?.getAttribute('aria-label')).toBe('移除「成交熱絡」')
    currentToast.value!.action!.run()
    await flushPromises()
    expect(kept()).toEqual([average(20), active])
    expect(pressed('above-ma:0')).toEqual(['之上'])
  })

  it('puts one back beside what was picked after coming here again', async () => {
    await show([average(20), active])
    await press('移除「在月線之上」')
    const { run } = currentToast.value!.action!
    page.unmount()
    page = mount(ScreenConditionsPage, { attachTo: document.body })
    await go('指標')
    await press('黃金交叉–')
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
    await press('之上：在月線之上，443 檔')
    expect(kept()).toEqual([active])
    expect(pressed('above-ma:0')).toEqual([])
    await press('之上：在月線之上，443 檔')
    expect(kept()).toEqual([average(20), active])
  })

  it('is emptied at once, the industry too, and filled again by 復原', async () => {
    const ui = await show([average(20), active])
    ui.set('screenIndustry', '半導體業')
    await flushPromises()
    expect(text()).toContain('上市，3 個條件')
    await press('全部清掉')
    expect(kept()).toEqual([])
    expect(asked().industry).toBeNull()
    expect(page.findAll('[data-row]')).toHaveLength(0)
    expect(text()).toContain('沒有其他條件')
    expect(button('全部清掉')).toBeUndefined()
    // Beside what has been picked since.
    await go('指標')
    await press('黃金交叉–')
    currentToast.value!.action!.run()
    await flushPromises()
    expect(kept()).toHaveLength(3)
    expect(kept()).toEqual(
      expect.arrayContaining([
        average(20),
        active,
        expect.objectContaining({ feature: 'kd-golden' }),
      ]),
    )
    expect(asked().industry).toBe('半導體業')
  })
})

it('narrows to a market and an industry, and lets go of it', async () => {
  await show([])
  await page
    .findAll('[role=radio]')
    .find((one) => one.text() === '上櫃')!
    .trigger('click')
  await press('全部產業')
  await press('半導體84')
  expect(asked()).toMatchObject({ market: 'otc', industry: '半導體業' })
  await press('半導體84')
  expect(asked().industry).toBeNull()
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
  // Not all ten sides before anything is on screen.
  expect(counting.mock.calls.length).toBeLessThan(5)
  await vi.waitFor(() => expect(row('ma-bullish:0').text()).toMatch(/多頭排列\s*7\s*空頭排列\s*7/))
  // And no further once it is left.
  await go('價格')
  page.unmount()
  counting.mockClear()
  await new Promise((done) => setTimeout(done, 30))
  expect(counting).not.toHaveBeenCalled()
  page = mount(ScreenConditionsPage, { attachTo: document.body })
  clock.mockRestore()
})
