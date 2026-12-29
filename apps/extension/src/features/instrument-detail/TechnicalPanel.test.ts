// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, ref, shallowRef, type PropType } from 'vue'

import type { Candle } from '@tickside/core/domain/candle'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { ChartDrawing } from '@/ui/chart/drawing'
import { useUi } from '@/stores/ui'

import TechnicalPanel from './TechnicalPanel.vue'
import type { ShownPattern } from './use-patterns'

const candle = (i: number): Candle => ({
  time: 1_790_000_000 + i * 86_400,
  open: 10,
  high: 11,
  low: 9,
  close: 10,
  volume: 1,
})
const bars = Array.from({ length: 40 }, (_, i) => candle(i))
vi.mock('@/queries/candles', () => ({
  useCandles: (ids: () => InstrumentId[]) => ({
    data: computed(() => ({ [ids()[0]!]: bars })),
    isPlaceholderData: ref(false),
    dataUpdatedAt: ref(Date.now()),
    isFetching: ref(false),
    isError: ref(false),
  }),
}))
const own = {
  patterns: shallowRef<ShownPattern[] | null>(null),
  supported: ref(true),
  waiting: ref(false),
  failed: ref(false),
  lastText: ref('12/28 '),
  chart: ref({ bars: {} }),
  retry: vi.fn<() => void>(),
}
vi.mock('./use-patterns', () => ({ usePatterns: () => own }))
const scale = {
  data: ref<{ date: string; factor: number }[] | undefined>([]),
  state: ref<'all' | 'coming' | 'missing'>('all'),
}
vi.mock('@/queries/price-scale', () => ({ usePriceScale: () => scale }))
const asked = vi.hoisted(() => vi.fn<(wish: unknown) => void>())
vi.mock('@/features/screen/look-like', () => ({
  askForLikeness: (_: unknown, wish: unknown) => asked(wish),
}))
const Chart = defineComponent({
  name: 'CandleChart',
  props: {
    bars: { type: Array as PropType<readonly Candle[]>, default: () => [] },
    drawing: { type: Object as PropType<ChartDrawing | null>, default: null },
    reveal: { type: Number, default: 0 },
  },
  template: '<div />',
})

const pattern = (id: string, name: string, over: Partial<ShownPattern> = {}): ShownPattern => ({
  id,
  name,
  stage: '還差 2.1% 突破 52.3',
  stageHint: '12/28 收盤離突破價 52.3 還差 2.1%',
  loud: true,
  likeness: '像 87',
  long: '30 天',
  touches: '',
  steps: false,
  length: 30,
  from: 10,
  lines: [[1, 2]],
  level: [3, 3],
  levelHint: '虛線是突破價 52.3',
  price: '52.3',
  ...over,
})
const W = pattern('double-bottom', 'W 底')
const BOX = pattern('box', '箱型整理', { lines: [[4, 4]], level: [5, 5] })

let left: ReturnType<typeof mount> | undefined
/** As the page does: what is picked comes back as what to draw. */
async function open(props: { id?: InstrumentId; pattern?: string; preview?: boolean } = {}) {
  left?.unmount()
  const { id = 'tse:2330', ...rest } = props
  const wrapper = mount(TechnicalPanel, {
    props: {
      instrumentId: id,
      preview: true,
      ...rest,
      onPickPattern: (picked?: string) => void wrapper.setProps({ pattern: picked }),
    },
    global: { stubs: { CandleChart: Chart } },
    attachTo: document.body,
  })
  left = wrapper
  await flushPromises()
  const chart = () => wrapper.getComponent(Chart).props()
  const named = (name: string) =>
    wrapper.findAll('button').find((button) => button.text().startsWith(name))
  const press = async (name: string) => {
    await named(name)!.trigger('click')
    await flushPromises()
  }
  const pressMenu = async (text: string) => {
    await wrapper.get('[aria-label$="種型態與說明"]').trigger('click')
    await flushPromises()
    const all = [...document.querySelectorAll<HTMLElement>('[role=dialog] button')]
    const button = all.find((one) => one.textContent.includes(text))
    button?.click()
    await flushPromises()
    return button
  }
  return { wrapper, chart, named, press, pressMenu }
}

describe('the patterns on 技術', () => {
  beforeEach(async () => {
    own.patterns.value = [W, BOX]
    own.supported.value = true
    scale.state.value = 'all'
    own.waiting.value = own.failed.value = false
    asked.mockClear()
    await useUi().ready
    useUi().set('patternLinesHidden', false)
    useUi().set('chartPeriod', 'd')
  })

  afterEach(() => void vi.useRealTimers())

  it('names them with how far along they are in the half zone, and draws the first', async () => {
    const { chart, named } = await open()
    expect(named('W 底')!.text()).toContain('還差 2.1% 突破 52.3')
    expect(named('W 底')!.attributes('aria-pressed')).toBe('true')
    expect(chart().drawing).toEqual({ lines: W.lines, level: W.level })
    expect(chart().reveal).toBeGreaterThan(0)
  })

  it('takes the line off with a press, on every stock from then on, and puts it back', async () => {
    const first = await open()
    const before = first.chart().reveal
    await first.press('W 底')
    expect(first.chart().drawing).toBeNull()
    // It stays where it was, and nothing moves.
    expect(first.named('W 底')!.attributes('aria-pressed')).toBe('false')
    expect(first.chart().reveal).toBe(before)
    const other = await open({ id: 'tse:1101' })
    expect(other.named('W 底')).toBeDefined()
    expect(other.chart().drawing).toBeNull()
    await other.press('W 底')
    expect(other.chart().drawing?.lines).toBe(W.lines)
    expect((await open()).chart().drawing?.lines).toBe(W.lines)
  })

  it('tells of the step an ex-dividend makes in its lines, where one does', async () => {
    const { named } = await open()
    expect(named('W 底')!.attributes('data-tooltip')).not.toContain('除權息')
    own.patterns.value = [{ ...W, steps: true }]
    await flushPromises()
    expect(named('W 底')!.attributes('data-tooltip')).toContain('除權息或減資那天')
  })

  it('draws the one picked among all of them, and brings it into view', async () => {
    const { chart, pressMenu } = await open()
    const before = chart().reveal
    await pressMenu('箱型整理')
    expect(chart().drawing).toEqual({ lines: BOX.lines, level: BOX.level })
    expect(chart().reveal).not.toBe(before)
  })

  it('stays with the same pattern in other bars that have it, and else draws their first', async () => {
    const { chart } = await open({ pattern: 'box' })
    const weekly = { ...BOX, lines: [[7, 7]] }
    own.patterns.value = null
    useUi().set('chartPeriod', 'w')
    await flushPromises()
    expect(chart().drawing).toBeNull()
    own.patterns.value = [W, weekly]
    await flushPromises()
    expect(chart().drawing?.lines).toBe(weekly.lines)
    own.patterns.value = [W]
    await flushPromises()
    expect(chart().drawing?.lines).toBe(W.lines)
  })

  it('draws the one 選股 found even where lines are off, and that alone', async () => {
    useUi().set('patternLinesHidden', true)
    expect((await open({ pattern: 'box' })).chart().drawing?.lines).toBe(BOX.lines)
    expect((await open({ pattern: 'gone' })).chart().drawing).toBeNull()
    expect(useUi().state.value.patternLinesHidden).toBe(true)
  })

  it('leaves the chart alone while only the words change, or data comes in again', async () => {
    const { chart, named } = await open()
    const { drawing, reveal } = chart()
    own.patterns.value = [{ ...W, stage: '今天突破 52.3' }, BOX]
    await flushPromises()
    expect(named('W 底')!.text()).toContain('今天突破 52.3')
    expect(chart().drawing).toBe(drawing)
    own.patterns.value = [{ ...W, lines: [[1, 2, 3]] }, BOX]
    await flushPromises()
    expect(chart().drawing).not.toBe(drawing)
    expect(chart().reveal).toBe(reveal)
  })

  it('takes a stock with its bars and length to 選股', async () => {
    const { wrapper, pressMenu } = await open()
    await pressMenu('找像它的')
    expect(asked).toHaveBeenCalledWith({
      id: 'tse:2330',
      period: 'd',
      length: 30,
      chart: own.chart.value,
    })
    expect(wrapper.emitted('screen')).toHaveLength(1)
  })

  it('offers that for listed stocks alone, in bars that 選股 has', async () => {
    for (const id of ['tse:0050', 'us:AAPL', 'tse:t00'] as const)
      expect(await (await open({ id })).pressMenu('找像它的')).toBeUndefined()
    useUi().set('chartPeriod', '15m')
    expect(await (await open()).pressMenu('找像它的')).toBeUndefined()
    useUi().set('chartPeriod', '60m')
    expect(await (await open()).pressMenu('找像它的')).toBeDefined()
  })

  it('says nothing of no patterns, but does while it cannot tell', async () => {
    own.patterns.value = []
    const { wrapper } = await open()
    expect(wrapper.text()).not.toContain('型態')
    scale.state.value = 'coming'
    await flushPromises()
    expect(wrapper.text()).toContain('資料還在下載，型態可能會變')
    scale.state.value = 'missing'
    await flushPromises()
    expect(wrapper.text()).toContain('資料沒下載到，型態可能不準')
    own.patterns.value = null
    own.failed.value = true
    await flushPromises()
    await wrapper
      .findAll('button')
      .find((one) => one.text().includes('重試'))!
      .trigger('click')
    expect(own.retry).toHaveBeenCalled()
    own.supported.value = false
    await flushPromises()
    expect(wrapper.text()).not.toContain('型態')
  })

  it('says it is looking only where that takes a while', async () => {
    vi.useFakeTimers()
    own.patterns.value = null
    own.waiting.value = true
    const { wrapper } = await open()
    expect(wrapper.text()).not.toContain('正在找型態')
    await vi.advanceTimersByTimeAsync(500)
    expect(wrapper.text()).toContain('正在找型態')
    own.waiting.value = false
    own.patterns.value = []
    await flushPromises()
    expect(wrapper.text()).not.toContain('型態')
  })
})

const closesOf = (panel: Awaited<ReturnType<typeof open>>) =>
  [0, 19, 20, 39].map((i) => panel.chart().bars[i]!.close)

describe('還原', () => {
  /** Half the price from the 20th bar on: one share became two. */
  const SPLIT = [{ date: new Date(bars[20]!.time * 1000).toISOString().slice(0, 10), factor: 0.5 }]
  beforeEach(async () => {
    own.patterns.value = []
    own.waiting.value = own.failed.value = false
    scale.data.value = SPLIT
    scale.state.value = 'all'
    await useUi().ready
    useUi().set('chartPeriod', 'd')
    useUi().set('chartAsTraded', false)
  })

  it('is on until turned off, and then off on every stock, until turned on again', async () => {
    const first = await open()
    expect(first.named('還原')!.attributes('aria-pressed')).toBe('true')
    expect(closesOf(first)).toEqual([5, 5, 10, 10])
    await first.press('還原')
    expect(first.named('還原')!.attributes('aria-pressed')).toBe('false')
    expect(closesOf(first)).toEqual([10, 10, 10, 10])
    const other = await open({ id: 'otc:6488' })
    expect(other.named('還原')!.attributes('aria-pressed')).toBe('false')
    expect(closesOf(other)).toEqual([10, 10, 10, 10])
    await other.press('還原')
    expect(closesOf(other)).toEqual([5, 5, 10, 10])
  })

  it('is there in full screen and in months, not for what has nothing to adjust', async () => {
    const { wrapper, named } = await open({ preview: false })
    await wrapper.setProps({ fullscreen: true })
    expect(named('還原')).toBeDefined()
    useUi().set('chartPeriod', 'm')
    await flushPromises()
    expect(named('還原')).toBeDefined()
    for (const id of ['tse:t00', 'fut:WTX&', 'us:AAPL'] as const) {
      const panel = await open({ id })
      expect(panel.named('還原')).toBeUndefined()
      expect(closesOf(panel)).toEqual([10, 10, 10, 10])
    }
  })

  it('waits for what to go by, rather than saying there are no bars', async () => {
    scale.data.value = undefined
    const { wrapper } = await open()
    expect(wrapper.findComponent(Chart).exists()).toBe(false)
    expect(wrapper.text()).not.toContain('尚無 K 線資料')
    scale.data.value = SPLIT
    await flushPromises()
    expect(wrapper.findComponent(Chart).exists()).toBe(true)
  })

  it('is marked while the gaps may not all be filled, and says why', async () => {
    const { named, press } = await open()
    const marked = () => named('還原')!.find('svg').exists()
    const hint = () => named('還原')!.attributes('data-tooltip')
    expect(marked()).toBe(false)
    scale.state.value = 'coming'
    await flushPromises()
    expect([marked(), hint()]).toEqual([true, expect.stringContaining('還在下載')])
    scale.state.value = 'missing'
    await flushPromises()
    expect([marked(), hint()]).toEqual([true, expect.stringContaining('沒下載到')])
    // As traded nothing is missing from the prices.
    await press('還原')
    expect([marked(), hint()]).toEqual([false, expect.stringContaining('當時的成交價')])
  })
})
