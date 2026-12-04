<script setup lang="ts">
import {
  CandlestickSeries,
  createChart,
  HistogramSeries,
  LineSeries,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
  type MouseEventParams,
  type UTCTimestamp,
} from 'lightweight-charts'
import { markRaw, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { themedChartOptions } from './base-options'
import { onThemeChange, resolveColor } from './colors'
import { marketTimeFormat } from './time'

/** One plotted series, aligned with `bars` (`null` where the indicator has no value yet). */
export interface ChartLine {
  id: string
  /** Design token for the colour, e.g. `--series-1`. Histograms colour by sign instead. */
  color: `--${string}`
  values: readonly (number | null)[]
  kind?: 'line' | 'histogram'
}

/** A sub-chart under the candles (KD, MACD…). */
export interface ChartPane {
  lines: readonly ChartLine[]
  /** Fixed scale, e.g. 0–100 for oscillators; otherwise the pane autoscales. */
  range?: { min: number; max: number }
  /** Dashed reference levels, e.g. 20 and 80. */
  levels?: readonly number[]
}

/**
 * Candlesticks with volume, line overlays (moving averages, bands) and an optional indicator pane.
 * Scroll and zoom are enabled; the visible range resets only when `viewKey` changes (another
 * instrument or period), not on every data refresh, so polling never yanks the user's zoom.
 * Emits the bar index under the crosshair (`null` when the pointer leaves) for the legend.
 */
const props = defineProps<{
  bars: readonly {
    time: number
    open: number
    high: number
    low: number
    close: number
    volume: number
  }[]
  overlays: readonly ChartLine[]
  pane?: ChartPane | null
  timeZone: string
  /** Minute bars show times on the axis; daily and longer show dates. */
  intraday: boolean
  formatPrice: (price: number) => string
  viewKey: string
  /** Bars visible after a reset. */
  initialBars?: number
}>()

const emit = defineEmits<{ hover: [index: number | null] }>()

const container = ref<HTMLDivElement>()
let chart: IChartApi | null = null
let candles: ISeriesApi<'Candlestick'> | null = null
let volume: ISeriesApi<'Histogram'> | null = null
/** Plotted indicator series by `${pane}:${line id}`; rebuilt when the set of lines changes. */
const plotted = new Map<string, ISeriesApi<'Line'> | ISeriesApi<'Histogram'>>()
let plottedShape = ''
let stopThemeWatch: (() => void) | null = null
let shownKey = ''

const time = (seconds: number) => seconds as UTCTimestamp

function lineSet() {
  const main = props.overlays.map((line) => ({ pane: 0, line }))
  const sub = (props.pane?.lines ?? []).map((line) => ({ pane: 1, line }))
  return [...main, ...sub]
}

/** Creates or removes series (and the second pane) when the chosen indicators change. */
function syncSeries() {
  if (!chart) return
  const shape = JSON.stringify([
    lineSet().map(({ pane, line }) => `${pane}:${line.id}:${line.kind ?? 'line'}`),
    props.pane?.levels,
    props.pane?.range,
  ])
  if (shape === plottedShape) return
  plottedShape = shape
  for (const series of plotted.values()) chart.removeSeries(series)
  plotted.clear()
  if (chart.panes().length > 1) chart.removePane(1)

  // Captured now: the chart may call the autoscale provider after the props have moved on.
  const range = props.pane?.range
  for (const { pane, line } of lineSet()) {
    const common = {
      priceLineVisible: false,
      lastValueVisible: false,
      // Price-pane lines use the instrument's price format; oscillators their own scale.
      priceFormat:
        pane === 0
          ? { type: 'custom' as const, formatter: props.formatPrice, minMove: 0.01 }
          : {
              type: 'custom' as const,
              formatter: (value: number) => value.toFixed(range ? 0 : 2),
              minMove: 0.01,
            },
      ...(pane === 1 && range
        ? {
            autoscaleInfoProvider: () => ({
              priceRange: { minValue: range.min, maxValue: range.max },
            }),
          }
        : {}),
    }
    const series =
      line.kind === 'histogram'
        ? chart.addSeries(HistogramSeries, common, pane)
        : chart.addSeries(
            LineSeries,
            { ...common, lineWidth: 1, crosshairMarkerVisible: false },
            pane,
          )
    plotted.set(`${pane}:${line.id}`, series)
  }

  const first = props.pane?.lines[0] && plotted.get(`1:${props.pane.lines[0].id}`)
  for (const level of props.pane?.levels ?? []) {
    first?.createPriceLine({
      price: level,
      color: resolveColor('--border-strong'),
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: false,
    })
  }
  const panes = chart.panes()
  panes[0]?.setStretchFactor(3)
  panes[1]?.setStretchFactor(1)
}

function applyTheme() {
  if (!chart || !candles) return
  chart.applyOptions(themedChartOptions())
  const up = resolveColor('--candle-up')
  const down = resolveColor('--candle-down')
  candles.applyOptions({
    upColor: up,
    downColor: down,
    borderUpColor: up,
    borderDownColor: down,
    wickUpColor: up,
    wickDownColor: down,
  })
  // Level lines carry resolved colours too: rebuild everything on a theme change.
  plottedShape = ''
  render()
}

function render() {
  if (!chart || !candles || !volume) return
  const bars = props.bars
  candles.setData(
    bars.map((bar) => ({
      time: time(bar.time),
      open: bar.open,
      high: bar.high,
      low: bar.low,
      close: bar.close,
    })),
  )
  const up = resolveColor('--volume-up')
  const down = resolveColor('--volume-down')
  volume.setData(
    bars.map((bar) => ({
      time: time(bar.time),
      value: bar.volume,
      color: bar.close >= bar.open ? up : down,
    })),
  )

  syncSeries()
  const histogramUp = resolveColor('--up', 0.55)
  const histogramDown = resolveColor('--down', 0.55)
  for (const { pane, line } of lineSet()) {
    const series = plotted.get(`${pane}:${line.id}`)
    if (!series) continue
    const color = resolveColor(line.color)
    series.applyOptions({ color })
    series.setData(
      bars.flatMap((bar, i) => {
        const value = line.values[i]
        if (value == null) return [{ time: time(bar.time) }]
        if (line.kind !== 'histogram') return [{ time: time(bar.time), value }]
        return [{ time: time(bar.time), value, color: value >= 0 ? histogramUp : histogramDown }]
      }),
    )
  }

  if (shownKey !== props.viewKey && bars.length > 0) {
    shownKey = props.viewKey
    const count = props.initialBars ?? 90
    chart.timeScale().setVisibleLogicalRange({ from: bars.length - count, to: bars.length + 2 })
  }
}

function onCrosshairMove(param: MouseEventParams) {
  if (!param.point || param.logical === undefined) return emit('hover', null)
  const index = Math.round(param.logical)
  emit('hover', index >= 0 && index < props.bars.length ? index : null)
}

onMounted(() => {
  const format = marketTimeFormat(props.timeZone, props.intraday)
  const themed = themedChartOptions()
  chart = markRaw(
    createChart(container.value!, {
      ...themed,
      autoSize: true,
      // No global priceFormatter: it would also format the indicator pane's axis as a price.
      localization: { timeFormatter: format.timeFormatter },
      timeScale: {
        ...themed.timeScale,
        timeVisible: props.intraday,
        tickMarkFormatter: format.tickMarkFormatter,
      },
    }),
  )
  candles = chart.addSeries(CandlestickSeries, {
    priceLineVisible: false,
    priceFormat: { type: 'custom', formatter: props.formatPrice, minMove: 0.01 },
  })
  volume = chart.addSeries(HistogramSeries, {
    priceScaleId: 'volume',
    priceFormat: { type: 'volume' },
    priceLineVisible: false,
    lastValueVisible: false,
  })
  chart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } })
  candles.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.25 } })
  chart.subscribeCrosshairMove(onCrosshairMove)
  stopThemeWatch = onThemeChange(applyTheme)
  applyTheme()
})

watch(() => [props.bars, props.overlays, props.pane, props.viewKey], render)

onBeforeUnmount(() => {
  stopThemeWatch?.()
  chart?.unsubscribeCrosshairMove(onCrosshairMove)
  chart?.remove()
  chart = candles = volume = null
  plotted.clear()
})
</script>

<template>
  <div ref="container" class="h-full w-full" />
</template>
