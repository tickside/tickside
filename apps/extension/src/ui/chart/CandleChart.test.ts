// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import CandleChart from './CandleChart.vue'
import type { ChartDrawing } from './drawing'

const fake = vi.hoisted(() => ({
  series: [] as { options: Record<string, unknown>; data: { time: number }[]; labels: unknown[] }[],
  range: null as { from: number; to: number } | null,
}))
vi.mock('lightweight-charts', () => {
  const pane = {
    setStretchFactor: vi.fn<() => void>(),
    getStretchFactor: () => 1,
    getHeight: () => 100,
  }
  const timeScale = {
    setVisibleLogicalRange: (range: { from: number; to: number }) => void (fake.range = range),
    getVisibleLogicalRange: () => fake.range,
  }
  return {
    LineStyle: { Solid: 0, Dashed: 2 },
    CandlestickSeries: 'candles',
    LineSeries: 'line',
    HistogramSeries: 'histogram',
    createChart: () => ({
      addSeries: (_: unknown, options: Record<string, unknown>) => {
        const own = { options, data: [] as { time: number }[], labels: [] as unknown[] }
        fake.series.push(own)
        return Object.assign(own, {
          setData: (data: { time: number }[]) => void (own.data = data),
          applyOptions: (more: object) => void Object.assign(own.options, more),
          createPriceLine: (label: unknown) => void own.labels.push(label),
          priceScale: () => ({ applyOptions: vi.fn<() => void>() }),
        })
      },
      removeSeries: (one: (typeof fake.series)[number]) =>
        void fake.series.splice(fake.series.indexOf(one), 1),
      panes: () => [{ ...pane, getHTMLElement: () => null }],
      timeScale: () => timeScale,
      applyOptions: vi.fn<() => void>(),
      subscribeCrosshairMove: vi.fn<() => void>(),
      unsubscribeCrosshairMove: vi.fn<() => void>(),
      remove: vi.fn<() => void>(),
    }),
  }
})

const COUNT = 200
const barsOf = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    time: i,
    open: 1,
    high: 2,
    low: 1,
    close: 2,
    volume: 1,
  }))
const running = (from: number, to: number) =>
  Array.from({ length: COUNT }, (_, i) => (i >= from && i <= to ? i : null))
/** Begins before the 90 bars a chart opens with. */
const drawing: ChartDrawing = { lines: [running(60, 180)], level: running(150, 199) }

const nothing: ChartDrawing | null = null

const show = () =>
  mount(CandleChart, {
    props: {
      bars: barsOf(COUNT),
      overlays: [{ id: 'ma', color: '--series-2', values: running(5, 199) }],
      panes: [],
      mainWeight: 1,
      timeZone: 'Asia/Taipei',
      intraday: false,
      formatPrice: String,
      viewKey: 'tse:2330:d',
      drawing: nothing,
      reveal: 0,
    },
  })
/** Those over the candles besides the average. */
const drawnNow = () => fake.series.filter(({ options }) => options.lineWidth === 2)

describe('CandleChart draws a pattern', () => {
  beforeEach(() => {
    fake.series = []
    fake.range = null
  })

  it('over its own bars only, the price that completes it dashed and on the axis', async () => {
    const chart = show()
    expect(drawnNow()).toHaveLength(0)
    await chart.setProps({ drawing, reveal: 1 })
    const [line, level] = drawnNow()
    expect(line!.options).toMatchObject({ lineStyle: 0 })
    expect(line!.labels).toEqual([])
    expect(level!.options).toMatchObject({ lineStyle: 2 })
    expect(level!.labels).toMatchObject([
      { price: 199, axisLabelVisible: true, lineVisible: false },
    ])
    const times = line!.data.map(({ time }) => time)
    expect([times[0], times.at(-1), times.length]).toEqual([60, 180, 121])
    await chart.setProps({ drawing: null })
    expect(drawnNow()).toHaveLength(0)
  })

  it('all in view when told to, and never moves what is in view otherwise', async () => {
    const chart = show()
    expect(fake.range).toEqual({ from: 110, to: 202 })
    await chart.setProps({ drawing, reveal: 1 })
    expect(fake.range!.from).toBeLessThan(60)
    expect(fake.range!.to).toBe(202)
    // The user zooms in; then a poll brings another bar, and the lines anew.
    const own = { from: 150, to: 190 }
    fake.range = own
    await chart.setProps({ bars: barsOf(COUNT + 1), drawing: { ...drawing } })
    expect(drawnNow()).toHaveLength(2)
    await chart.setProps({ drawing: null })
    expect(fake.range).toBe(own)
    await chart.setProps({ drawing, reveal: 2 })
    await nextTick()
    expect(fake.range).not.toBe(own)
  })
})
