// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, nextTick, ref, shallowRef } from 'vue'

import { PATTERN_BY_ID } from '@tickside/core/compute/patterns/patterns'
import type { Candle, CandlePeriod } from '@tickside/core/domain/candle'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'

import { usePatterns } from './use-patterns'

const days = shallowRef<Candle[] | undefined>([])
const daysFailed = ref(false)
/** Another security's days, while its own are on their way. */
const daysOfBefore = ref(false)
/** When the candles were fetched: those of the chart, and the days that weeks are made of. */
const fetched = ref(0)
const asked = vi.hoisted(() => ({ days: false }))
vi.mock('@/queries/candles', () => ({
  useCandles: (ids: () => InstrumentId[], _: string, enabled: { value: boolean }) => ({
    data: computed(() => {
      asked.days = enabled.value
      return enabled.value && days.value ? { [ids()[0]!]: days.value } : undefined
    }),
    isError: daysFailed,
    isPlaceholderData: daysOfBefore,
    dataUpdatedAt: fetched,
  }),
}))
/** What the chart multiplies its closes by. */
const factors = shallowRef<number[] | null>(null)
const rescales = ref<{ date: string; factor: number }[] | undefined>([])
vi.mock('@/queries/calendars', () => ({
  useMarketCalendars: () => ref({ tse: new Set(), otc: new Set(), fut: new Set(), us: new Set() }),
}))
const state = ref<{ screenStrictness: string | null }>({ screenStrictness: null })
vi.mock('@/stores/ui', () => ({ useUi: () => ({ state }) }))

/** A W between 100 and 130, ending on Wednesday 2026-12-23 above the top in its middle, 116. */
const TURNS = PATTERN_BY_ID.get('double-bottom')!.icon[0]!
function heightAt(x: number) {
  const k = Math.max(
    1,
    TURNS.findIndex(([at]) => at >= x),
  )
  const [[x0, y0], [x1, y1]] = [TURNS[k - 1]!, TURNS[k]!]
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
}
const LAST = Date.parse('2026-12-23T13:30:00+08:00') / 1000
/** The `back`-th weekday before the last. */
const dayAt = (back: number) => {
  if (back === -1) return LAST + 86_400
  let time = LAST
  for (let left = back; left > 0;) {
    time -= 86_400
    if (![0, 6].includes(new Date(time * 1000).getUTCDay())) left--
  }
  return time
}
const bar = (time: number, close: number): Candle => ({
  time,
  open: close,
  high: close + 0.2,
  low: close - 0.2,
  close,
  volume: 1,
})
const LENGTH = 60
const ago = (back: number) => new Date(dayAt(back) * 1000).toISOString().slice(0, 10)
const closes = Array.from({ length: LENGTH }, (_, i) => 100 + 30 * heightAt(i / (LENGTH - 1)))
const w = closes.map((close, i) => bar(dayAt(LENGTH - 1 - i), close))
const today = Date.parse('2026-12-24T13:30:00+08:00') / 1000

const BENT = 8
const quoteAt = (price: number, over: Partial<Quote> = {}): Quote => ({
  id: 'tse:2330',
  name: '台積電',
  price,
  prevClose: 100,
  open: price,
  high: price,
  low: price,
  volume: 1,
  limitUp: 110,
  limitDown: 90,
  bids: [],
  asks: [],
  time: Date.parse('2026-12-24T10:00:00+08:00'),
  ...over,
})

const [id, period, shown, quote] = [
  ref<InstrumentId>('tse:2330'),
  ref<CandlePeriod>('d'),
  shallowRef<Candle[]>(w),
  shallowRef<Quote>(),
]
let wrapper: ReturnType<typeof mount>
function look() {
  let result!: ReturnType<typeof usePatterns>
  wrapper = mount(
    defineComponent({
      setup() {
        result = usePatterns(id, period, shown, quote, fetched, rescales, factors)
        return () => null
      },
    }),
  )
  return result
}
const bottomOf = (result: ReturnType<typeof usePatterns>) =>
  result.patterns.value?.find((one) => one.id === 'double-bottom')

describe('usePatterns', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-24T10:00:10+08:00') })
    id.value = 'tse:2330'
    period.value = 'd'
    shown.value = w
    quote.value = undefined
    rescales.value = []
    factors.value = null
    fetched.value = Date.now()
    daysOfBefore.value = false
    daysFailed.value = asked.days = false
    state.value = { screenStrictness: null }
  })
  afterEach(() => {
    wrapper.unmount()
    vi.useRealTimers()
  })

  it('tells how far along each is, with a price for every candle its lines run over', () => {
    const own = bottomOf(look())!
    expect(own.name).toBe('W 底')
    expect(own.stage).toMatch(/^突破 116\.0 第 \d+ 天$/)
    expect(own.stageHint).toMatch(/^12\/23 收在突破價 116\.0 之上/)
    expect(own.level).toHaveLength(w.length)
    expect(own.level!.at(-1)).not.toBeNull()
    expect(own.lines[0]!.findIndex((price) => price !== null)).toBe(own.from)
    expect(own.from).toBe(w.length - own.length)
  })

  it("goes by the bars that are over, and says where today's price is", async () => {
    const result = look()
    const before = bottomOf(result)!
    // Today's crashes below everything: no W any more, were it to count.
    shown.value = [...w, bar(today, 91)]
    quote.value = quoteAt(91)
    await nextTick()
    const own = bottomOf(result)!
    expect(own.likeness).toBe(before.likeness)
    expect(own.lines[0]!.at(-1)).toBeNull()
    expect(own.stage).toBe('突破 116.0 今天跌回')
    quote.value = quoteAt(140)
    await nextTick()
    expect(bottomOf(result)!.stage).toBe(before.stage)
    expect(result.lastText.value).toBe('12/23 ')
    // The market is closed since, but these bars are from before that; and the closing auction can
    // come in late.
    vi.setSystemTime(new Date('2026-12-24T14:00:00+08:00'))
    await vi.advanceTimersByTimeAsync(30_000)
    expect(result.lastText.value).toBe('12/23 ')
    fetched.value = Date.parse('2026-12-24T13:49:00+08:00')
    await nextTick()
    expect(result.lastText.value).toBe('12/23 ')
    // Over, and judged like the others.
    fetched.value = Date.parse('2026-12-24T13:50:00+08:00')
    await nextTick()
    expect(result.lastText.value).toBe('12/24 ')
    expect(bottomOf(result)).toBeUndefined()
  })

  it('leaves out a day that went ex until by how much is known, and compares no price of it', async () => {
    vi.setSystemTime(new Date('2026-12-24T14:00:00+08:00'))
    fetched.value = Date.now()
    const result = look()
    const before = bottomOf(result)!
    shown.value = [...w, bar(today, closes.at(-1)! * 0.9)]
    quote.value = quoteAt(closes.at(-1)! * 0.9, { limitUp: 99, limitDown: 81 })
    await nextTick()
    expect(result.lastText.value).toBe('12/23 ')
    expect(bottomOf(result)!.stage).toBe(before.stage)
    rescales.value = [{ date: '2026-12-24', factor: 0.9 }]
    await nextTick()
    expect(result.lastText.value).toBe('12/24 ')
    expect(bottomOf(result)).toBeDefined()
  })

  it('keeps the very lines while only the price moves: the chart is not drawn again for that', async () => {
    quote.value = quoteAt(140)
    const result = look()
    const before = bottomOf(result)!
    quote.value = quoteAt(100)
    await nextTick()
    const own = bottomOf(result)!
    expect(own.stage).not.toBe(before.stage)
    expect([own.lines === before.lines, own.level === before.level]).toEqual([true, true])
  })

  it('knows of an ex-dividend within it, at which its lines step, not of one before', async () => {
    const result = look()
    expect(bottomOf(result)!.steps).toBe(false)
    rescales.value = [{ date: ago(10), factor: 0.999 }]
    await nextTick()
    expect(bottomOf(result)!.steps).toBe(true)
    rescales.value = [{ date: ago(400), factor: 0.999 }]
    await nextTick()
    expect(bottomOf(result)!.steps).toBe(false)
  })

  it('tells still looking, and days that did not come, from nothing to find', async () => {
    rescales.value = undefined
    const result = look()
    const states = () => [result.waiting.value, result.failed.value]
    expect(states()).toEqual([true, false])
    rescales.value = []
    await nextTick()
    expect(states()).toEqual([false, false])
    // Listed the other day.
    shown.value = w.slice(-5)
    await nextTick()
    expect(result.patterns.value).toBeNull()
    expect(states()).toEqual([false, false])
    period.value = 'w'
    days.value = undefined
    await nextTick()
    expect(states()).toEqual([true, false])
    daysFailed.value = true
    await nextTick()
    expect(states()).toEqual([false, true])
  })

  it('makes weeks of days, which it asks for only then', async () => {
    const result = look()
    expect(asked.days).toBe(false)
    // Five days of the same close to each week, the last over on Wednesday.
    const weeks = Array.from({ length: 26 }, (_, i) => 100 + 30 * heightAt(i / 25))
    days.value = weeks.flatMap((close, i) =>
      Array.from({ length: i === 25 ? 3 : 5 }, (_, k) => bar(dayAt((25 - i) * 5 + 2 - k), close)),
    )
    shown.value = weeks.map((close, i) => bar(dayAt((25 - i) * 5), close))
    period.value = 'w'
    await nextTick()
    const own = bottomOf(result)!
    expect(asked.days).toBe(true)
    expect(own.long).toBe('26 週')
    expect(own.lines[0]!.every((price) => price !== null)).toBe(true)
    // Yesterday counts, though its week goes on.
    expect(result.lastText.value).toBe('12/23 ')
    expect(result.waiting.value).toBe(false)
    // Nothing is told by the days of the security before.
    daysOfBefore.value = true
    await nextTick()
    expect([result.patterns.value, result.waiting.value]).toEqual([null, true])
  })

  it('draws at the prices of an adjusted chart, without steps', async () => {
    rescales.value = [{ date: ago(20), factor: 0.999 }]
    const result = look()
    expect(result.patterns.value!.some(({ steps }) => steps)).toBe(true)
    const traded = result.patterns.value!
    const raw = traded.flatMap(({ lines }) => lines).find((line) => line.some((p) => p !== null))!
    const by = shown.value.map((_, i) => (i < 30 ? 0.5 : 1))
    factors.value = by
    await nextTick()
    const line = result.patterns
      .value!.flatMap(({ lines }) => lines)
      .find((own) => own.some((p) => p !== null))!
    expect(line).toEqual(raw.map((price, i) => price && price * by[i]!))
    expect(result.patterns.value!.some(({ steps }) => steps)).toBe(false)
  })

  it('tells a price on the scale of today once it is known what today went ex', async () => {
    // Ex a tenth today: 111 is above what 116 has become, 104.4.
    vi.setSystemTime(new Date('2026-12-24T11:00:00+08:00'))
    fetched.value = Date.now()
    shown.value = [...shown.value.filter(({ time }) => time <= LAST), bar(dayAt(-1), 111)]
    quote.value = quoteAt(111, { prevClose: closes.at(-1)!, time: Date.now() })
    rescales.value = [{ date: '2026-12-24', factor: 0.9 }]
    factors.value = shown.value.map((_, i) => (i < shown.value.length - 1 ? 0.9 : 1))
    const result = look()
    const own = bottomOf(result)!
    expect(own.stage).toMatch(/^突破 104\.\d+ 第 \d+ 天$/)
    expect(own.levelHint).toContain(own.price)
    // The line and the words are of one price.
    const level = own.level!.findLast((price) => price !== null)!
    expect(level).toBeCloseTo(Number(own.price), 0)
    quote.value = quoteAt(100, { prevClose: closes.at(-1)!, time: Date.now() })
    await nextTick()
    expect(bottomOf(result)!.stage).toMatch(/今天跌回$/)
  })

  it('goes by the minutes that are over, and says where the price is now', async () => {
    // Hours, the last over at eleven and one on its way to twelve.
    const eleven = Date.parse('2026-12-24T11:00:00+08:00') / 1000
    const hours = closes.map((close, i) => bar(eleven - (LENGTH - 1 - i) * 3600, close))
    vi.setSystemTime(new Date('2026-12-24T11:20:00+08:00'))
    fetched.value = Date.now()
    period.value = '60m'
    shown.value = [...hours, bar(eleven + 3600, 91)]
    quote.value = quoteAt(91)
    const result = look()
    expect(result.lastText.value).toBe('12/24 11:00 的 60 分 K ')
    expect(bottomOf(result)!.stage).toBe('突破 116.0 現在跌回')
    // Without one on its way the price is that of the last.
    shown.value = hours
    await nextTick()
    expect(result.lastText.value).toBe('12/24 11:00 的 60 分 K ')
    expect(bottomOf(result)!.stage).toMatch(/^突破 116\.0 第 \d+ 根$/)
  })

  it('goes by the clock and the money of where it trades', async () => {
    // Thursday noon in New York, Friday in Taipei; a fall of a third there is no ex-dividend.
    id.value = 'us:AAPL'
    // Its days are dated by their close, when Taipei is a day further.
    const start = Date.parse('2026-12-24T16:00:00-05:00') / 1000
    vi.setSystemTime(new Date('2026-12-24T12:00:00-05:00'))
    fetched.value = Date.now()
    const inNewYork = w.map((one) => bar(one.time + 15.5 * 3600, one.close))
    shown.value = [...inNewYork, bar(start, 60)]
    quote.value = quoteAt(60, { limitUp: null, limitDown: null, time: Date.now() })
    const result = look()
    expect(result.lastText.value).toBe('12/23 ')
    expect(bottomOf(result)!.stage).toBe('突破 115.99 今天跌回')
    // Seen the day after, before the bars are.
    vi.setSystemTime(new Date('2026-12-25T12:00:00-05:00'))
    await vi.advanceTimersByTimeAsync(30_000)
    expect(bottomOf(result)!.stage).toBe('突破 115.99 12/24 跌回')
  })

  it('is as strict as 選股 was asked to be', async () => {
    // Bent out of shape: like a W by less than the 80 it usually takes.
    shown.value = w.map((one, i) => bar(one.time, one.close + BENT * Math.sin(i / 5)))
    const result = look()
    const found = () => bottomOf(result)?.likeness.startsWith('像 7') === true
    expect(found()).toBe(false)
    state.value = { screenStrictness: 'loose' }
    await nextTick()
    expect(found()).toBe(true)
  })

  it('waits for the ex-dividends known, and does not look in months', async () => {
    rescales.value = undefined
    const result = look()
    expect(result.patterns.value).toBeNull()
    rescales.value = []
    await nextTick()
    expect(result.patterns.value).not.toBeNull()
    period.value = 'm'
    await nextTick()
    expect([result.supported.value, result.patterns.value]).toEqual([false, null])
  })
})
