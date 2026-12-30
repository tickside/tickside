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

import { NO_STAGES } from '@/queries/screen'
import type * as ScreenQuery from '@/queries/screen'
import type { Screening, ScreenWish } from '@/queries/screen'
import { useUi } from '@/stores/ui'
import { PAGE_MEMORY, type PageMemory } from '@/ui/page/page-memory'
import { currentToast } from '@/ui/toast/toast'

import type { ScreenCondition } from './screen-conditions'
import ScreenCataloguePage from './ScreenCataloguePage.vue'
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
const cross = (days: number, held: number) => ({
  feature: 'ma-cross-up',
  slots: { days, held, within: 1 },
})
const candle = (feature: string, within: number) => ({ feature, slots: { within } })
let page: VueWrapper
/** Both pages over 選股, as the app has them: each kept as it was left, one over the other. */
interface Open {
  kind: 'conditions' | 'catalogue'
  section?: string | undefined
  memory: PageMemory
}
const pages = shallowRef<readonly Open[]>([])
const push = (kind: Open['kind'], section?: string) =>
  (pages.value = [...pages.value, { kind, section, memory: { scroll: 0, state: new Map() } }])
const back = () => (pages.value = pages.value.slice(0, -1))
const App = defineComponent(() => {
  provide(PAGE_MEMORY, () => pages.value.at(-1)!.memory)
  return () => {
    const top = pages.value.at(-1)
    if (top?.kind === 'conditions')
      return h(ScreenConditionsPage, {
        onBack: back,
        onAdd: (section?: string) => push('catalogue', section),
      })
    if (top) return h(ScreenCataloguePage, { section: top.section, onBack: back })
    return h('p', '選股')
  }
})
async function show(conditions: ScreenCondition[]) {
  const ui = useUi()
  await ui.ready
  ui.set('screenShape', { kind: 'any', pattern: null, points: null, snapped: false, like: null })
  ui.set('screenConditions', conditions)
  ui.set('screenIndustries', null)
  ui.set('screenSort', null)
  ui.set('twMarket', null)
  pages.value = []
  push('conditions')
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
/** To a kind of all there are, from either page. */
const go = async (name: string) => {
  if (pages.value.at(-1)?.kind === 'conditions') await press('加條件')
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
    total: 1000,
    unknown: 0,
    alone: [],
    stages: NO_STAGES,
    without: [],
    industries: [{ name: '半導體業', count: 84 }],
  }
})
afterEach(() => page.unmount())

describe('選股條件', () => {
  it('says in words what is asked, and opens one at a time to change it', async () => {
    await show([average(60), active])
    expect(names()).toEqual(['在季線之上', '成交熱絡'])
    expect(row('成交熱絡').text()).toContain('近 5 天均量 500 張以上')
    expect(page.find('[role=group][aria-labelledby]').exists()).toBe(false)
    await open('成交熱絡')
    expect(chosen('每天至少幾張')).toEqual(['500 張'])
    await answer('每天至少幾張', '1,000 張')
    expect(kept()).toEqual([average(60), { ...active, slots: { lots: 1000, days: 5 } }])
    expect(chosen('每天至少幾張')).toEqual(['1,000 張'])
    await open('在季線之上')
    expect(question('每天至少幾張')).toBeUndefined()
    await open('在季線之上')
    expect(question('均線')).toBeUndefined()
  })

  it('stays open in its place when a number renames it', async () => {
    await show([average(60), active])
    await open('在季線之上')
    await answer('均線', '月線')
    expect(names()).toEqual(['在月線之上', '成交熱絡'])
    expect(chosen('均線')).toEqual(['月線'])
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

  it('is one asked for once, but not before the page is left', async () => {
    await show([average(20), average(60)])
    await open('在季線之上')
    await answer('均線', '月線')
    expect(names()).toEqual(['在月線之上', '在月線之上'])
    await press('返回')
    expect(kept()).toEqual([average(20)])
  })

  it('lets go of one, and 復原 has it back where it was, still open', async () => {
    await show([average(100), active, candle('candle-doji', 3)])
    await open('成交熱絡')
    await press('拿掉「在 100 日線之上」')
    expect(names()).toEqual(['成交熱絡', '十字線'])
    expect(question('每天至少幾張')).toBeDefined()
    // The keyboard goes on from the one that took its place.
    expect(document.activeElement?.getAttribute('aria-label')).toBe('拿掉「成交熱絡」')
    await undo()
    expect(kept()).toEqual([average(100), active, candle('candle-doji', 3)])
    expect(question('每天至少幾張')).toBeDefined()
  })

  it('puts one back beside what was picked after leaving', async () => {
    await show([average(100), active])
    await press('拿掉「在 100 日線之上」')
    const { run } = currentToast.value!.action!
    await go('指標')
    await tick('KD 黃金交叉')
    run()
    await flushPromises()
    expect(kept()!.map(({ feature }) => feature)).toEqual([
      'above-ma',
      'average-volume',
      'kd-golden',
    ])
  })

  it('is emptied at once, the industry too, and filled again by 復原', async () => {
    const ui = await show([average(20), active])
    ui.set('screenIndustries', ['半導體業'])
    await flushPromises()
    await press('全部拿掉')
    expect(kept()).toEqual([])
    expect(asked().industries).toEqual([])
    expect(text()).toContain('還沒有條件')
    expect(button('全部拿掉')).toBeUndefined()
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
  })
})

describe('the one open, after the page of all there are', () => {
  const [month, season, half] = [average(20), average(60), average(120)]
  it('is the same one, though another before it was let go of there', async () => {
    await show([month, season, active])
    await open('在季線之上')
    await go('均線')
    await tick('在月線之上')
    await press('完成')
    expect(names()).toEqual(['在季線之上', '成交熱絡'])
    expect(chosen('均線')).toEqual(['季線'])
  })
  it('is the same one, though another came back by 復原 meanwhile', async () => {
    await show([average(100), season, active])
    await open('在季線之上')
    await press('拿掉「在 100 日線之上」')
    const { run } = currentToast.value!.action!
    await go('均線')
    run()
    await flushPromises()
    await press('完成')
    expect(names()).toEqual(['在 100 日線之上', '在季線之上', '成交熱絡'])
    expect(chosen('均線')).toEqual(['季線'])
  })
  it('is the same one, though what repeated another is gone', async () => {
    await show([season, month, half])
    await open('在月線之上')
    await answer('均線', '季線')
    await go('價格')
    await press('完成')
    expect(names()).toEqual(['在季線之上', '在半年線之上'])
    expect(chosen('均線')).toEqual(['季線'])
  })
  it('is none where it was let go of', async () => {
    await show([month, season])
    await open('在月線之上')
    await go('均線')
    await tick('在月線之上')
    await press('完成')
    expect(question('均線')).toBeUndefined()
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
    await press('完成')
    await press('拿掉「站上月線」')
    expect(kept()).toEqual([cross(20, 20)])
    await undo()
    expect(kept()).toEqual([cross(20, 10), cross(20, 20)])
  })
})

describe('加條件', () => {
  it('has a name and how many it has, and tells at the bottom what was picked', async () => {
    await show([])
    await go('均線')
    expect(tally('在月線之上')).toBe('443')
    await tick('在月線之上')
    expect(kept()).toEqual([average(20)])
    expect(ticked()).toEqual(['在月線之上'])
    expect(text()).toContain('在月線之上收盤高於 20 日均線')
    expect(text()).toContain('99 檔符合條件')
    // Nothing opens among them.
    expect(page.findAll('input')).toHaveLength(0)
    await tick('在月線之上')
    expect(kept()).toEqual([])
    expect(text()).not.toContain('收盤高於 20 日均線')
  })

  it('leads from the one just picked to its numbers, and is done where it began', async () => {
    await show([active])
    await go('均線')
    await tick('在季線之上')
    await press('調整')
    expect(names()).toEqual(['成交熱絡', '在季線之上'])
    expect(chosen('均線')).toEqual(['季線'])
    expect(document.activeElement).toBe(row('在季線之上').get('[data-open]').element)
    // Once: not again on the next way back.
    await open('在季線之上')
    await go('價格')
    await press('完成')
    expect(names()).toEqual(['成交熱絡', '在季線之上'])
    expect(question('均線')).toBeUndefined()
    expect(document.activeElement?.hasAttribute('data-add')).toBe(true)
  })

  it('shows one at numbers of its own among the others, counted by them', async () => {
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

  it('offers 復原 only where numbers would be lost', async () => {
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

  it('goes on telling of the last picked while another is let go of', async () => {
    await show([])
    await go('均線')
    await tick('在季線之上')
    await tick('在月線之上')
    await tick('在季線之上')
    expect(text()).toContain('收盤高於 20 日均線')
    expect(button('調整')).toBeDefined()
  })

  it('opens where it was left, but for 產業, which has a way of its own', async () => {
    await show([])
    await go('籌碼')
    await press('完成')
    await press('全部產業')
    expect(cell('半導體')).toBeDefined()
    // The keyboard goes back to what led there.
    await press('完成')
    expect(document.activeElement?.hasAttribute('data-industries')).toBe(true)
    await press('加條件')
    expect(cell('外資連買')).toBeDefined()
  })

  it('says why there is no count', async () => {
    await show([])
    await go('均線')
    expect(tally('在季線之上')).toBe('–')
    expect(cell('在季線之上')!.attributes('data-tooltip')).toContain('選了才會下載')
    expect(text()).toContain('「–」要更多天的資料，選了才會下載')
    await tick('在季線之上')
    expect(cell('在季線之上')!.attributes('data-tooltip')).toContain('資料不足')
  })

  it('tells by the kinds how many are picked in each', async () => {
    const ui = await show([average(20), average(100), active])
    ui.set('screenIndustries', ['半導體業'])
    await go('均線')
    const kinds = page.findAll('[role=radio]').map((one) => one.text())
    expect(kinds).toEqual([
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
      '產業1',
    ])
  })
})

describe('加分', () => {
  it('is one that keeps no stock out, and is told where it is closed', async () => {
    await show([average(20), active])
    expect(text()).toContain('98 檔符合條件')
    await open('在月線之上')
    await press('加分：不符合也列出，只是排後面')
    expect(kept()).toContainEqual({ ...average(20), bonus: true })
    expect(text()).toContain('99 檔符合條件')
    await open('在月線之上')
    expect(row('在月線之上').text()).toContain('加分')
    await open('在月線之上')
    await answer('均線', '季線')
    expect(kept()).toContainEqual({ ...average(60), bonus: true })
    await press('加分：不符合也列出，只是排後面')
    expect(asked().conditions).toHaveLength(2)
    await open('在季線之上')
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
  it('says so where it is picked too, and lets go of it there', async () => {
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
  await press('全部產業')
  await tick('半導體')
  expect(asked()).toMatchObject({ market: 'otc', industries: ['半導體業'] })
  expect(tally('半導體')).toBe('84')
  await tick('水泥')
  expect(asked().industries).toEqual(['半導體業', '水泥工業'])
  await tick('半導體')
  expect(asked().industries).toEqual(['水泥工業'])
  await press('電子全選')
  expect(asked().industries).toEqual(['水泥工業', '半導體業'])
  await press('完成')
  expect(text()).toContain('水泥、半導體')
  await press('改回全部產業')
  expect(asked().industries).toEqual([])
})

it('goes back a page at a time, from the head or the foot', async () => {
  await show([active])
  await go('均線')
  await press('返回')
  expect(names()).toEqual(['成交熱絡'])
  await press('看結果')
  expect(text()).toBe('選股')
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
  await press('完成')
  counting.mockClear()
  await new Promise((done) => setTimeout(done, 30))
  expect(counting).not.toHaveBeenCalled()
  clock.mockRestore()
})

describe('what takes more than closes', () => {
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
    await press('完成')
    // Only a bonus: what the others find is found.
    await open('EPS 成長')
    await press('加分：不符合也列出，只是排後面')
    expect(text()).toContain('0 檔符合條件')
  })

  it('says what one without numbers means, which can still be a bonus', async () => {
    await show([{ feature: 'eps-turned', slots: {} }])
    expect(row('轉虧為盈').text()).toContain('最近四季合計賺錢，前四季合計是虧損')
    await open('轉虧為盈')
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

  it('says what failed and tries again on either page, and counts nothing as none', async () => {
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
