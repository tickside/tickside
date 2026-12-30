// @vitest-environment happy-dom
import { flushPromises, mount, type DOMWrapper, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  computed,
  defineComponent,
  h,
  provide,
  ref,
  shallowRef,
  toValue,
  type MaybeRefOrGetter,
} from 'vue'

import { NO_STAGES, type Screening } from '@tickside/core/compute/screening/result'
import type * as ScreenQuery from '@/queries/screen'
import type { ScreenWish } from '@/queries/screen'
import { useUi } from '@/stores/ui'
import { PAGE_MEMORY, type PageMemory } from '@/ui/page/page-memory'
import { PAGE_SEARCH } from '@/ui/page/search-key'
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
const rows = {
  loading: ref(new Set<string>()),
  failed: ref(new Set<string>()),
  offered: ref(new Set<string>()),
  offeredStocks: ref(0),
  seconds: ref(0),
  missing: ref(0),
  late: ref(0),
  isAllLate: ref(false),
  error: ref<unknown>(null),
  progress: ref(null),
  agree: vi.fn<() => void>(),
}
/** Made anew when there is more to count by, as the days of a report. */
const saved = ref(0)
const awaited = computed(() => [companiesLoading.value, saved.value])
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
      rows,
      holderTable: { loading: ref(false), failed: ref(false), error: ref(null) },
      awaited,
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
const cross = (days: number, held: number) => ({
  feature: 'ma-cross-up',
  slots: { days, held, within: 1 },
})
const candle = (feature: string, within: number) => ({ feature, slots: { within } })
const macd = (feature: string) => ({
  feature,
  slots: { fast: 12, slow: 26, signal: 9, within: 1 },
})
let page: VueWrapper
/** Over 選股, as the app has it: kept as it was left while it is in the history. */
const memory = shallowRef<PageMemory>()
const isOpen = ref(true)
const ownSearch = ref<(() => void) | null>(null)
const App = defineComponent(() => {
  provide(PAGE_MEMORY, () => memory.value!)
  provide(PAGE_SEARCH, { folded: computed(() => true), open: () => {}, own: ownSearch })
  return () =>
    isOpen.value
      ? h(ScreenConditionsPage, { onBack: () => (isOpen.value = false) })
      : h('p', '選股')
})
const leave = async () => {
  isOpen.value = false
  await flushPromises()
}
const comeBack = async () => {
  isOpen.value = true
  await flushPromises()
}
async function show(conditions: ScreenCondition[]) {
  const ui = useUi()
  await ui.ready
  ui.set('screenShape', { kind: 'any', pattern: null, points: null, snapped: false, like: null })
  ui.set('screenConditions', conditions)
  ui.set('screenIndustries', null)
  ui.set('screenSort', null)
  ui.set('twMarket', null)
  ui.set('screenSettingsHeight', null)
  memory.value = { scroll: 0, state: new Map() }
  isOpen.value = true
  page = mount(App, { attachTo: document.body })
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
  await page
    .findAll('[role=radio]')
    .find((own) => own.text().startsWith(name))!
    .trigger('click')
  await flushPromises()
}

const names = () => page.findAll('[data-condition] [data-name]').map((one) => one.text())
const row = (name: string) =>
  page.findAll('[data-condition]').find((one) => one.get('[data-name]').text() === name)!
const open = async (name: string) => {
  await row(name).get('[data-open]').trigger('click')
  await flushPromises()
}
const count = (name: string) => row(name).get('[data-count]').text()
/** Under every kind alike. */
const chips = () => page.findAll('[data-chip]').map((one) => one.text())
const pressed = () => page.findAll('[data-chip][aria-expanded=true]').map((one) => one.text())
const chip = async (name: string) => {
  await page
    .findAll('[data-chip]')
    .find((one) => one.text() === name)!
    .trigger('click')
  await flushPromises()
}
/** What can be changed, and of which. */
const settings = () => page.find('#condition-settings [role=group]').attributes('aria-label')
const isAdjusting = () => page.find('#condition-settings').exists()
const isMore = () => button('更多設定')!.attributes('aria-expanded')
const search = async (term: string) => {
  if (!page.find('input[aria-label=搜條件或產業]').exists()) await press('搜條件')
  await page.get('input[aria-label=搜條件或產業]').setValue(term)
  await new Promise((done) => setTimeout(done, 200))
  await flushPromises()
}
/** What it asks to be ready to count. */
const looked = () => new Set(asked().looking!.map((one) => 'feature' in one && one.feature))
const esc = () => page.get('input[aria-label=搜條件或產業]').trigger('keydown', { key: 'Escape' })
/** What a question has to choose from, and which of it is on. */
const question = (ask: string) =>
  page.findAll('[role=group][aria-labelledby]').find((one) => one.get('p').text() === ask)!
const chosen = (ask: string) =>
  question(ask)
    .findAll('[aria-pressed=true]')
    .map((one) => one.text())
const answer = async (ask: string, label: string) => {
  const one = question(ask)
    .findAll('button')
    .find((own) => own.text() === label)!
  one.element.focus()
  await one.trigger('click')
  await flushPromises()
}

const cell = (name: string) =>
  page
    .findAll<HTMLElement>('[role=checkbox]')
    .find((one) => one.find('[data-name]').exists() && one.get('[data-name]').text() === name)
const tick = async (name: string) => {
  const one = cell(name)
  if (!one) throw new Error(`no condition ${name}`)
  one.element.focus()
  await one.trigger('click')
  await flushPromises()
}
const ticked = () =>
  page.findAll('[role=checkbox][aria-checked=true] [data-name]').map((one) => one.text())
const tally = (name: string) => cell(name)!.text().replace(name, '').trim()
const pending = (name: string) => cell(name)!.find('.animate-pulse').exists()
const undo = async () => {
  currentToast.value!.action!.run()
  await flushPromises()
}
async function type(
  input: Pick<DOMWrapper<HTMLInputElement>, 'element' | 'trigger'>,
  value: string,
) {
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
    candidates: null,
    total: 1000,
    unknown: 0,
    alone: [],
    stages: NO_STAGES,
    without: [],
    industries: [{ name: '半導體業', count: 84 }],
  }
})
afterEach(() => page.unmount())

describe('those picked', () => {
  it('are told in words with how many meet each, and adjusted under the list one at a time', async () => {
    alone.value = { ...alone.value, 'above-ma 60': 512, 'average-volume 500': 730 }
    await show([average(60), active])
    expect(names()).toEqual(['在季線之上', '成交熱絡'])
    expect(row('成交熱絡').text()).toContain('近 5 天均量 500 張以上')
    expect([count('在季線之上'), count('成交熱絡')]).toEqual(['512', '730'])
    expect(isAdjusting()).toBe(false)
    await open('成交熱絡')
    // Not among the rows, which are to stay where they are.
    expect(page.get('[aria-label=已選的條件]').find('[aria-labelledby]').exists()).toBe(false)
    expect(chosen('每天至少幾張')).toEqual(['500 張'])
    await answer('每天至少幾張', '1,000 張')
    expect(kept()).toEqual([average(60), { ...active, slots: { lots: 1000, days: 5 } }])
    expect(chosen('每天至少幾張')).toEqual(['1,000 張'])
    await open('在季線之上')
    expect(settings()).toBe('在季線之上的設定')
    expect(question('每天至少幾張')).toBeUndefined()
    await open('在季線之上')
    expect(isAdjusting()).toBe(false)
  })

  it('does not ask again what the question asks', async () => {
    await show([{ feature: 'big-rise', slots: { times: 2.5 } }])
    await open('大漲')
    expect(question('漲幅是平常的幾倍以上')).toBeDefined()
    expect(page.get('#condition-settings').text()).not.toContain('漲幅是平常的 2.5 倍以上')
  })

  it('stays the one adjusted when a number renames it', async () => {
    await show([average(60), active])
    await open('在季線之上')
    await answer('均線', '月線')
    expect(names()).toEqual(['在月線之上', '成交熱絡'])
    expect(chosen('均線')).toEqual(['月線'])
    expect(settings()).toBe('在月線之上的設定')
  })

  it('takes any other number typed, within what can be asked, and Esc takes it back', async () => {
    await show([average(20)])
    await open('在月線之上')
    await answer('均線', '自己填')
    const input = () => question('均線').get('input')
    expect(document.activeElement).toBe(input().element)
    await type(input(), '100')
    expect(kept()).toEqual([average(100)])
    expect(names()).toEqual(['在 100 日線之上'])
    await type(input(), '9999')
    expect(kept()).toEqual([average(240)])
    expect(input().element.value).toBe('240')
    input().element.value = '30'
    await input().trigger('keydown', { key: 'Escape' })
    // What a browser does as the field is left, if it still reads differently.
    if (input().element.value !== '240') await input().trigger('change')
    expect(kept()).toEqual([average(240)])
    // Left, it is one of the usual again.
    await input().trigger('blur')
    expect(question('均線').find('input').exists()).toBe(false)
    expect(chosen('均線')).toEqual(['年線'])
  })

  it('has what is rarely changed behind 更多設定, and types what only makes sense together', async () => {
    const golden = { feature: 'macd-golden', slots: { fast: 12, slow: 26, signal: 9, within: 1 } }
    await show([golden])
    await open('MACD 黃金交叉')
    expect(page.findAll('input')).toHaveLength(0)
    await press('更多設定')
    expect(page.findAll('input').map((one) => one.element.value)).toEqual(['12', '26', '9'])
    await type(page.findAll('input')[0]!, '10')
    expect(kept()).toEqual([{ ...golden, slots: { ...golden.slots, fast: 10 } }])
  })

  it('are asked for once each, but not before the page is left', async () => {
    await show([average(20), average(60)])
    await open('在季線之上')
    await answer('均線', '月線')
    expect(names()).toEqual(['在月線之上', '在月線之上'])
    await press('返回')
    expect(kept()).toEqual([average(20)])
  })

  it('are let go of one by one, and 復原 has one back where it was', async () => {
    await show([average(100), active, candle('candle-doji', 3)])
    await open('成交熱絡')
    await press('拿掉「在 100 日線之上」')
    expect(names()).toEqual(['成交熱絡', '十字線'])
    // Another than the one adjusted: that goes on.
    expect(settings()).toBe('成交熱絡的設定')
    // The keyboard goes on from the one that took its place.
    expect(document.activeElement?.getAttribute('aria-label')).toBe('拿掉「成交熱絡」')
    await undo()
    expect(kept()).toEqual([average(100), active, candle('candle-doji', 3)])
    expect(settings()).toBe('成交熱絡的設定')
  })

  it('close the settings with the one they were of, and 復原 opens them again', async () => {
    await show([average(20), active])
    await open('在月線之上')
    await press('拿掉「在月線之上」')
    expect(isAdjusting()).toBe(false)
    await undo()
    expect(settings()).toBe('在月線之上的設定')
    // Not in place of another opened since.
    await press('拿掉「在月線之上」')
    await open('成交熱絡')
    await undo()
    expect(names()).toEqual(['在月線之上', '成交熱絡'])
    expect(settings()).toBe('成交熱絡的設定')
  })

  it('are emptied at once, the industry too, and filled again by 復原', async () => {
    const ui = await show([average(20), active])
    ui.set('screenIndustries', ['半導體業'])
    await open('成交熱絡')
    await press('全部拿掉')
    expect(kept()).toEqual([])
    expect(asked().industries).toEqual([])
    expect(text()).toContain('還沒有條件')
    expect(button('全部拿掉')).toBeUndefined()
    expect(isAdjusting()).toBe(false)
    // Beside what has been picked since.
    const { run } = currentToast.value!.action!
    await go('指標')
    await tick('KD 黃金交叉')
    run()
    await flushPromises()
    expect(
      kept()!
        .map(({ feature }) => feature)
        .toSorted(),
    ).toEqual(['above-ma', 'average-volume', 'kd-golden'])
    expect(asked().industries).toEqual(['半導體業'])
    expect(settings()).toBe('成交熱絡的設定')
  })

  it('go on with the one opened since when all are had back', async () => {
    await show([average(20), active])
    await press('全部拿掉')
    const { run } = currentToast.value!.action!
    await go('均線')
    await tick('在月線之上')
    await go('K 棒')
    await tick('十字線')
    await chip('十字線')
    run()
    await flushPromises()
    expect(settings()).toBe('十字線的設定')
    expect(pressed()).toEqual(['十字線'])
  })

  it('have the industries back by 復原 too', async () => {
    const ui = await show([active])
    ui.set('screenIndustries', ['半導體業', '水泥工業'])
    await flushPromises()
    await press('改回全部產業')
    expect(asked().industries).toEqual([])
    await undo()
    expect(asked().industries).toEqual(['半導體業', '水泥工業'])
  })

  it('say why there is no count of one', async () => {
    await show([average(60)])
    expect(count('在季線之上')).toBe('–')
    expect(row('在季線之上').get('[data-count]').attributes('data-tooltip')).toContain('資料不足')
  })
})

describe('adjusting while another kind is on the page', () => {
  it('changes any of those picked without leaving it', async () => {
    await show([average(60), active, candle('candle-doji', 3)])
    await go('籌碼')
    expect(chips()).toEqual(['在季線之上', '成交熱絡', '十字線'])
    expect(isAdjusting()).toBe(false)
    await chip('成交熱絡')
    await answer('每天至少幾張', '1,000 張')
    expect(kept()![1]).toEqual({ ...active, slots: { lots: 1000, days: 5 } })
    await chip('在季線之上')
    expect(chosen('均線')).toEqual(['季線'])
    expect(pressed()).toEqual(['在季線之上'])
    expect(cell('外資連買')).toBeDefined()
    await chip('在季線之上')
    expect(isAdjusting()).toBe(false)
  })

  it('hands the keyboard on to what it opened, and leaves the pointer be', async () => {
    await show([average(60), active])
    const one = row('成交熱絡').get<HTMLElement>('[data-open]')
    one.element.focus()
    await one.trigger('click', { detail: 1 })
    await flushPromises()
    expect(document.activeElement).toBe(one.element)
    await one.trigger('click', { detail: 0 })
    await one.trigger('click', { detail: 0 })
    await flushPromises()
    expect(document.activeElement?.textContent?.trim()).toBe('5 天')
    // The names are one stop, gone through with the arrows.
    expect(page.findAll('[data-chip][tabindex="0"]').map((own) => own.text())).toEqual(['成交熱絡'])
    const stop = page.get<HTMLElement>('[data-chip][tabindex="0"]')
    stop.element.focus()
    await stop.trigger('keydown', { key: 'ArrowLeft' })
    expect(document.activeElement?.textContent?.trim()).toBe('在季線之上')
  })

  it('keeps the keyboard when a name closes what it opened', async () => {
    await show([average(60), active])
    await open('成交熱絡')
    const own = page.get<HTMLElement>('[data-chip][aria-expanded=true]')
    own.element.focus()
    await own.trigger('click', { detail: 0 })
    await flushPromises()
    expect(isAdjusting()).toBe(false)
    expect(document.activeElement).toBe(button('調整「成交熱絡」')!.element)
  })

  it('begins anew with each: 更多設定 opened for one is not open for the next', async () => {
    await show([macd('macd-golden'), macd('macd-dead')])
    await go('均線')
    await chip('MACD 黃金交叉')
    await press('更多設定')
    expect(isMore()).toBe('true')
    await chip('MACD 死亡交叉')
    expect(isMore()).toBe('false')
    // Nor for one picked while they are open.
    await press('更多設定')
    await go('指標')
    await tick('MACD 上穿零軸')
    expect(settings()).toBe('MACD 上穿零軸的設定')
    expect(isMore()).toBe('false')
  })

  it('goes on from kind to kind', async () => {
    await show([average(60), active])
    await open('在季線之上')
    for (const kind of ['價格', '產業', '已選']) {
      await go(kind)
      expect(settings()).toBe('在季線之上的設定')
      expect(pressed()).toEqual(['在季線之上'])
    }
  })

  it('does not open by itself for one picked, and goes over to it when it is', async () => {
    await show([active])
    await go('均線')
    await tick('在月線之上')
    expect(isAdjusting()).toBe(false)
    // One press from what was just picked.
    await press('調整「在月線之上」')
    expect(chosen('均線')).toEqual(['月線'])
    await tick('在季線之上')
    expect(settings()).toBe('在季線之上的設定')
    // Another let go of leaves it be.
    await tick('在月線之上')
    expect(settings()).toBe('在季線之上的設定')
    await tick('在季線之上')
    expect(isAdjusting()).toBe(false)
    expect(kept()).toEqual([active])
  })

  it('is as tall as the arrow keys make it, and still is the next time', async () => {
    const ui = await show([active])
    await open('成交熱絡')
    ui.set('screenSettingsHeight', 200)
    await flushPromises()
    const style = () => page.get('#condition-settings').attributes('style')
    expect(style()).toContain('200px')
    await page.get('[role=separator]').trigger('keydown', { key: 'Home' })
    await flushPromises()
    expect(style()).toContain('72px')
    await press('收起')
    await open('成交熱絡')
    expect(style()).toContain('72px')
    expect(ui.state.value.screenSettingsHeight).toBe(72)
  })
})

describe('left and come back to', () => {
  const [month, season, half] = [average(20), average(60), average(120)]
  it('is on the kind it was, with the same one being adjusted', async () => {
    await show([month, season, active])
    await go('籌碼')
    await chip('在季線之上')
    await leave()
    await comeBack()
    expect(cell('外資連買')).toBeDefined()
    expect(chosen('均線')).toEqual(['季線'])
    expect(pressed()).toEqual(['在季線之上'])
  })
  it('has the same one, though what repeated another is gone', async () => {
    await show([season, month, half])
    await open('在月線之上')
    await answer('均線', '季線')
    await leave()
    await comeBack()
    expect(names()).toEqual(['在季線之上', '在半年線之上'])
    expect(settings()).toBe('在季線之上的設定')
  })
  it('puts one back beside what is there by then', async () => {
    await show([average(100), active])
    await press('拿掉「在 100 日線之上」')
    await leave()
    await undo()
    expect(kept()).toEqual([average(100), active])
  })
  it('is what it searched for too', async () => {
    await show([])
    await search('季線')
    await leave()
    await comeBack()
    expect(cell('在季線之上')).toBeDefined()
    expect(cell('外資連買')).toBeUndefined()
  })
})

describe('two of one name with other numbers', () => {
  it('are each let go of by themselves, and each comes back', async () => {
    await show([cross(20, 10), cross(20, 20)])
    await go('均線')
    expect(ticked()).toEqual(['站上月線', '站上月線'])
    const second = page
      .findAll<HTMLElement>('[role=checkbox]')
      .filter((one) => one.get('[data-name]').text() === '站上月線')[1]!
    await second.trigger('click')
    expect(kept()).toEqual([cross(20, 10)])
    await undo()
    expect(kept()).toEqual([cross(20, 10), cross(20, 20)])
    await go('已選')
    await press('拿掉「站上月線」')
    expect(kept()).toEqual([cross(20, 20)])
    await undo()
    expect(kept()).toEqual([cross(20, 10), cross(20, 20)])
  })
})

describe('all there are', () => {
  it('have a name and how many meet each, and a press picks or lets go', async () => {
    await show([])
    await go('均線')
    expect(tally('在月線之上')).toBe('443')
    await tick('在月線之上')
    expect(kept()).toEqual([average(20)])
    expect(ticked()).toEqual(['在月線之上'])
    expect(text()).toContain('99 檔符合條件')
    await tick('在月線之上')
    expect(kept()).toEqual([])
    expect(chips()).toEqual([])
  })

  it('can have other averages added, any number of them, each asked for its days at once', async () => {
    await show([average(20)])
    await go('均線')
    await press('在其他均線之上')
    expect(settings()).toBe('在 10 日線之上的設定')
    await answer('均線', '半年線')
    expect(kept()).toEqual([average(20), average(120)])
    await press('在其他均線之上')
    expect(kept()).toEqual([average(20), average(120), average(10)])
    // By length, not by when it was added.
    expect(ticked()).toEqual(['在月線之上', '在 10 日線之上', '在半年線之上'])
    await go('價格')
    await press('其他天數新低')
    expect(kept()!.at(-1)).toMatchObject({ feature: 'new-low', slots: { days: 20 } })
  })

  it('show one at numbers of its own among the others, counted by them', async () => {
    alone.value = { ...alone.value, 'above-ma 100': 77 }
    await show([average(100), candle('candle-doji', 3)])
    await go('均線')
    expect(ticked()).toEqual(['在 100 日線之上'])
    expect(tally('在 100 日線之上')).toBe('77')
    await go('K 棒')
    expect(tally('十字線')).toBe('90')
    await go('均線')
    await tick('在 100 日線之上')
    expect(kept()).toEqual([candle('candle-doji', 3)])
    expect(cell('在 100 日線之上')).toBeUndefined()
    // It is gone, and the keyboard is not.
    expect(document.activeElement?.getAttribute('role')).toBe('checkbox')
    await undo()
    expect(kept()).toEqual([average(100), candle('candle-doji', 3)])
  })

  it('offer 復原 only where numbers would be lost', async () => {
    await show([{ feature: 'volume-surge', slots: { days: 20, times: 4 } }])
    const before = currentToast.value
    await go('均線')
    await tick('在月線之上')
    await tick('在月線之上')
    expect(currentToast.value).toBe(before)
    await go('成交量')
    await tick('爆量')
    // Picked again first, it has only the numbers it began with.
    await tick('爆量')
    await undo()
    expect(kept()).toEqual([{ feature: 'volume-surge', slots: { days: 20, times: 4 } }])
  })

  it('say why there is no count', async () => {
    await show([])
    await go('均線')
    expect(tally('在季線之上')).toBe('–')
    expect(cell('在季線之上')!.attributes('data-tooltip')).toContain('選了才會下載')
    expect(text()).toContain('「–」要更多天的資料，選了才會下載')
    await tick('在季線之上')
    expect(cell('在季線之上')!.attributes('data-tooltip')).toContain('資料不足')
  })

  it('tell by the kinds how many are picked in each', async () => {
    const ui = await show([average(20), average(100), active])
    ui.set('screenIndustries', ['半導體業', '水泥工業'])
    await flushPromises()
    const kinds = page.findAll('[role=radio]').map((one) => one.text())
    expect(kinds).toEqual([
      '已選4',
      '均線2',
      '價格',
      '成交量1',
      '指標',
      'K 棒',
      '籌碼',
      '估值',
      '財報',
      '營收',
      '規模',
      '產業2',
    ])
  })

  it('are only counted, and what they take fetched, while they are on the page', async () => {
    await show([average(20)])
    expect(looked()).toEqual(new Set(['above-ma']))
    await go('財報')
    expect(looked()).toContain('roe-high')
    expect(looked()).not.toContain('yield-high')
    await go('產業')
    expect(looked()).toEqual(new Set())
    await search('殖利率')
    expect(looked()).toEqual(new Set(['yield-high']))
  })
})

describe('searching', () => {
  it('goes by the name or what is said of it, over every kind and the industries', async () => {
    await show([])
    await search('外資 連買')
    expect(cell('外資連買')).toBeDefined()
    expect(cell('外資連賣')).toBeUndefined()
    expect(cell('投信連買')).toBeUndefined()
    // Said of it, not in its name.
    await search('60 日均線')
    expect(cell('在季線之上')).toBeDefined()
    await search('半導體')
    await tick('半導體')
    expect(asked().industries).toEqual(['半導體業'])
    await search('沒有這種東西')
    expect(text()).toContain('找不到「沒有這種東西」')
    expect(page.findAll('[role=checkbox]')).toHaveLength(0)
  })

  it('picks as the kinds do, and what is picked can be adjusted there', async () => {
    await show([active])
    await search('在月線之上')
    expect(tally('在月線之上')).toBe('443')
    await tick('在月線之上')
    expect(ticked()).toEqual(['在月線之上'])
    await chip('在月線之上')
    expect(chosen('均線')).toEqual(['月線'])
    expect(kept()).toEqual([active, average(20)])
  })

  it('ends with Esc, once for the word and once for the box, or with a kind pressed', async () => {
    await show([active])
    await go('價格')
    await search('殖利率')
    await esc()
    await flushPromises()
    expect(cell('創一年新高')).toBeDefined()
    await esc()
    await flushPromises()
    expect(button('搜條件')).toBeDefined()
    expect(document.activeElement).toBe(button('搜條件')!.element)
    await search('殖利率')
    await go('價格')
    expect(cell('創一年新高')).toBeDefined()
    expect(button('搜條件')).toBeDefined()
  })

  it('leaves Esc to the input method while it composes', async () => {
    await show([active])
    await press('搜條件')
    const field = page.get('input[aria-label=搜條件或產業]')
    const event = new KeyboardEvent('keydown', {
      key: 'Escape',
      isComposing: true,
      bubbles: true,
      cancelable: true,
    })
    field.element.dispatchEvent(event)
    await flushPromises()
    expect(page.find('input[aria-label=搜條件或產業]').exists()).toBe(true)
    // Taken: neither the app nor the popup is to act on it.
    expect(event.defaultPrevented).toBe(true)
  })

  it('is what / opens there, and no other search is offered', async () => {
    await show([])
    expect(button('搜尋')).toBeUndefined()
    ownSearch.value!()
    await flushPromises()
    expect(document.activeElement?.getAttribute('aria-label')).toBe('搜條件或產業')
    await leave()
    expect(ownSearch.value).toBeNull()
  })
})

describe('加分', () => {
  it('is one that keeps no stock out, and is told in its row', async () => {
    await show([average(20), active])
    expect(text()).toContain('98 檔符合條件')
    await open('在月線之上')
    await press('加分：不符合也列出，只是排後面')
    expect(kept()).toContainEqual({ ...average(20), bonus: true })
    expect(text()).toContain('99 檔符合條件')
    expect(row('在月線之上').text()).toContain('加分')
    await answer('均線', '季線')
    expect(kept()).toContainEqual({ ...average(60), bonus: true })
    await press('加分：不符合也列出，只是排後面')
    expect(asked().conditions).toHaveLength(2)
    expect(row('在季線之上').text()).not.toContain('加分')
  })

  it('does not claim an order that is not used', async () => {
    const ui = await show([{ ...average(60), bonus: true }])
    ui.set('screenSort', 'turnover')
    await open('在季線之上')
    expect(text()).toContain('加分：不符合也列出，照成交值排')
    ui.set('screenSort', null)
  })
})

describe('nothing found', () => {
  beforeEach(() => (fewer.value = 100))
  it('names the one in the way, and lets go of it', async () => {
    result.value = { ...result.value!, without: [0, 41] }
    await show([average(20), active])
    expect(text()).toContain('0 檔符合條件')
    expect(text()).toContain('卡在「成交熱絡」，拿掉會有 41 檔')
    await press('拿掉')
    expect(kept()).toEqual([average(20)])
    expect(page.element.contains(document.activeElement)).toBe(true)
    await undo()
    expect(kept()).toEqual([average(20), active])
  })
  it('says so whichever kind is on the page, and lets go of it there', async () => {
    result.value = { ...result.value!, without: [41] }
    await show([active])
    await go('均線')
    expect(text()).toContain('卡在「成交熱絡」，拿掉會有 41 檔')
    await press('拿掉')
    expect(kept()).toEqual([])
    await undo()
    expect(kept()).toEqual([active])
  })
  it('goes by the musts alone, whatever is only a bonus before them', async () => {
    result.value = { ...result.value!, without: [41] }
    await show([{ ...average(20), bonus: true }, active])
    await press('拿掉')
    expect(kept()).toEqual([{ ...average(20), bonus: true }])
  })
  it('says so where no single one is', async () => {
    result.value = { ...result.value!, without: [0, 0], industries: [] }
    await show([average(20), active])
    expect(text()).toContain('只拿掉一個條件還是沒有')
    expect(button('拿掉')).toBeUndefined()
  })
})

it('narrows to any of several industries, and lets go of them', async () => {
  const ui = await show([])
  ui.set('twMarket', 'otc')
  await go('產業')
  await tick('半導體')
  expect(asked()).toMatchObject({ market: 'otc', industries: ['半導體業'] })
  expect(tally('半導體')).toBe('84')
  await tick('水泥')
  expect(asked().industries).toEqual(['半導體業', '水泥工業'])
  await tick('半導體')
  expect(asked().industries).toEqual(['水泥工業'])
  await press('電子全選')
  expect(asked().industries).toEqual(['水泥工業', '半導體業'])
  await go('已選')
  expect(text()).toContain('水泥、半導體')
  // Back to where they are picked.
  await page.get('[data-industries]').trigger('click')
  await flushPromises()
  expect(ticked()).toEqual(['半導體', '水泥'])
  await go('已選')
  await press('改回全部產業')
  expect(asked().industries).toEqual([])
})

it('is one page: from any kind it goes straight back, from the head or the foot', async () => {
  await show([active])
  for (const way of ['返回', '看結果']) {
    await go('均線')
    await press(way)
    expect(text()).toBe('選股')
    await comeBack()
  }
})

it('counts a few at a time, all of them in the end', async () => {
  let now = 0
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => now)
  // Slower than a step has time for.
  counting.mockImplementation(() => ((now += 20), 7))
  await show([])
  counting.mockClear()
  await go('價格')
  // Not all of them before anything is on screen.
  expect(counting.mock.calls.length).toBeLessThan(8)
  await vi.waitFor(() => expect(tally('連跌')).toBe('7'))
  // And no further once it is left.
  await go('指標')
  await leave()
  counting.mockClear()
  await new Promise((done) => setTimeout(done, 30))
  expect(counting).not.toHaveBeenCalled()
  clock.mockRestore()
})

describe('what takes more than closes', () => {
  it('is counted anew once more of it is there', async () => {
    await show([])
    await go('籌碼')
    expect(tally('外資連買')).toBe('–')
    alone.value = { ...alone.value, 'foreign-buy-run 3': 304 }
    saved.value++
    await flushPromises()
    expect(tally('外資連買')).toBe('304')
  })

  it('says that a stock at a time is only asked of those that meet the rest', async () => {
    await show([{ feature: 'brokers-buy-run', slots: { days: 3 } }])
    expect(count('主力連買')).toBe('–')
    const hint = row('主力連買').get('[data-count]').attributes('data-tooltip')
    expect(hint).toContain('主力連續 3 天以上買超。只查符合其他條件的股票')
    await go('籌碼')
    expect(cell('大戶持股增加')!.attributes('data-tooltip')).toContain('選了才查')
  })

  const growth = { feature: 'eps-growth', slots: { value: 0.2 } }

  it('is waited for in each that takes it, and said where nothing moves for it', async () => {
    counting.mockReturnValue(undefined)
    companiesLoading.value = new Set(['earnings'])
    await show([average(20), growth])
    await go('均線')
    // Closes are all this one takes.
    expect(pending('在月線之上')).toBe(false)
    await go('財報')
    expect(pending('EPS 成長')).toBe(true)
    expect(page.get('[role=status]').text()).toContain('正在載入 EPS')
    counting.mockReturnValue(840)
    companiesLoading.value = new Set()
    await flushPromises()
    expect(pending('EPS 成長')).toBe(false)
    expect(tally('EPS 成長')).toBe('840')
    expect(page.get('[role=status]').text()).not.toContain('正在載入')
  })

  it('is not told as no stocks when it did not come', async () => {
    fewer.value = 100
    counting.mockReturnValue(undefined)
    companiesFailed.value = new Set(['earnings'])
    await show([average(20), growth])
    expect(text()).toContain('看不出哪些股票符合條件')
    expect(text()).not.toMatch(/0 檔|卡在/)
    await go('財報')
    expect(tally('EPS 成長')).toBe('–')
    expect(cell('EPS 成長')!.attributes('data-tooltip')).toContain('沒有載入')
    // Nor put down to days that picking it would fetch.
    expect(text()).not.toContain('選了才會下載')
    await go('已選')
    // Only a bonus: what the others find is found.
    await open('EPS 成長')
    await press('加分：不符合也列出，只是排後面')
    expect(text()).toContain('0 檔符合條件')
  })

  it('says what one without numbers means, which can still be a bonus', async () => {
    await show([{ feature: 'eps-turned', slots: {} }])
    await open('轉虧為盈')
    expect(page.get('#condition-settings').text()).toContain('最近四季合計賺錢，前四季合計是虧損')
    expect(button('更多設定')).toBeUndefined()
    await press('加分：不符合也列出，只是排後面')
    expect(kept()).toEqual([{ feature: 'eps-turned', slots: {}, bonus: true }])
  })
})

describe('when there are no closes to count in', () => {
  beforeEach(() => {
    counting.mockReturnValue(undefined)
    result.value = { ...result.value!, date: null }
  })

  it('says what failed and tries again on any kind, and counts nothing as none', async () => {
    failed.value = [{ venue: 'tse', error: new Error('down') }]
    await show([average(20)])
    for (const there of [flushPromises, () => go('均線')]) {
      await there()
      expect(text()).toContain('上市的收盤沒有更新')
      expect(text()).toContain('還沒有收盤資料')
      expect(text()).not.toMatch(/\d 檔/)
      retry.mockClear()
      await page
        .findAll('button')
        .find((one) => one.text().includes('重試'))!
        .trigger('click')
      expect(retry).toHaveBeenCalledOnce()
    }
  })

  it('offers to go to the exchanges', async () => {
    failed.value = [{ venue: 'tse', error: new Error('down') }]
    exchangeSeconds.value = 325
    offered.value = ['tse']
    await show([])
    expect(text()).toContain('可以改從交易所下載')
    expect(text()).not.toContain('沒有更新')
    await press('從交易所下載')
    expect(fetchFromExchange).toHaveBeenCalledOnce()
  })

  it('does not go on showing how many there are on the other exchange', async () => {
    counting.mockReturnValue(3)
    const ui = await show([average(20)])
    await go('均線')
    expect(tally('在月線之上')).toBe('3')
    counting.mockReturnValue(undefined)
    ui.set('twMarket', 'otc')
    await flushPromises()
    expect(tally('在月線之上')).toBe('')
  })
})

it('asks for a long download where it is picked, and starts it once agreed to', async () => {
  sheets.offered.value = new Set(['institutional'])
  sheets.seconds.value = 150
  await show([])
  await go('籌碼')
  expect(text()).toContain('要多下載幾十天的法人買賣超才比得出來')
  await press('從交易所下載')
  expect(sheets.agree).toHaveBeenCalledOnce()
  sheets.offered.value = new Set()
})
