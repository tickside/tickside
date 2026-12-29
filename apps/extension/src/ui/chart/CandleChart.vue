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

import { formatCompact } from '../format'
import { themedChartOptions } from './base-options'
import { onThemeChange, resolveColor } from './colors'
import { extentOf, rangeShowing, type ChartDrawing } from './drawing'
import { marketTimeFormat } from './time'

/** One plotted series, aligned with `bars` (`null` where the indicator has no value yet). */
export interface ChartLine {
  id: string
  /** Design token for the colour, e.g. `--series-1`. Histograms colour themselves instead. */
  color: `--${string}`
  values: readonly (number | null)[]
  /**
   * `histogram` is coloured by sign (MACD OSC); `volume` by the bar's direction (close ≥ open),
   * like the candles.
   */
  kind?: 'line' | 'histogram' | 'volume'
}

/** A pane under the candles (volume, KD, MACD…). */
export interface ChartPane {
  /** Stable identity of the pane (its indicator id). */
  key: string
  lines: readonly ChartLine[]
  /** Fixed scale, e.g. 0–100 for oscillators; otherwise the pane autoscales. */
  range?: { min: number; max: number }
  /** Dashed reference levels, e.g. 20 and 80. */
  levels?: readonly number[]
  /** Height weight against the other panes. */
  weight: number
}

/** Where a pane sits inside the chart, in CSS px from its top-left, for overlay legends. */
export interface PaneBox {
  top: number
  height: number
}

/**
 * Candlesticks with line overlays (moving averages, bands) and any number of indicator panes
 * below, separated by draggable dividers (docs/architecture/frontend.md).
 * Scroll and zoom are enabled; the visible range resets only when `viewKey` changes (another
 * instrument or period), never on a data refresh, so polling does not yank the user's zoom. It
 * widens to take in the whole of `drawing` when `reveal` changes, and only then.
 *
 * Emits the bar index under the crosshair (`hover`), the pane positions whenever they change
 * (`layout`, for legends drawn over the chart) and new height weights after the user drags a
 * divider (`resize`: candle pane first, then each pane).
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
  panes: readonly ChartPane[]
  /** Height weight of the candle pane. */
  mainWeight: number
  timeZone: string
  /** Minute bars show times on the axis; daily and longer show dates. */
  intraday: boolean
  formatPrice: (price: number) => string
  viewKey: string
  /** Bars visible after a reset. */
  initialBars?: number
  /** Space kept free above the candles, in px, for a legend drawn over them. */
  topInset?: number
  drawing?: ChartDrawing | null
  /** Another number each time `drawing` is to be brought into view; 0 for not. */
  reveal?: number
}>()

const emit = defineEmits<{
  hover: [index: number | null]
  layout: [panes: PaneBox[]]
  resize: [weights: number[]]
}>()

const container = ref<HTMLDivElement>()
let chart: IChartApi | null = null
let candles: ISeriesApi<'Candlestick'> | null = null
/** Plotted indicator series by `${pane}:${line id}`; rebuilt when the set of lines changes. */
const plotted = new Map<string, ISeriesApi<'Line'> | ISeriesApi<'Histogram'>>()
let plottedShape = ''
let drawn: ISeriesApi<'Line'>[] = []
let revealed = 0
let appliedWeights = ''
let stopThemeWatch: (() => void) | null = null
let resizeObserver: ResizeObserver | null = null
let shownKey = ''

/** Behind a drawing the averages stand back: one of them has its colour. */
const BEHIND = 0.45
const overlayAlpha = () => (props.drawing ? BEHIND : 1)

const time = (seconds: number) => seconds as UTCTimestamp

function lineSet() {
  const main = props.overlays.map((line) => ({ pane: 0, line, def: undefined }))
  const sub = props.panes.flatMap((def, i) => def.lines.map((line) => ({ pane: i + 1, line, def })))
  return [...main, ...sub]
}

/** Creates or removes series and panes when the chosen indicators change. */
function syncSeries() {
  if (!chart) return
  const shape = JSON.stringify([
    lineSet().map(({ pane, line }) => `${pane}:${line.id}:${line.kind ?? 'line'}`),
    props.panes.map((pane) => [pane.key, pane.levels, pane.range]),
  ])
  if (shape === plottedShape) return
  plottedShape = shape
  appliedWeights = ''
  for (const series of plotted.values()) chart.removeSeries(series)
  plotted.clear()
  for (let i = chart.panes().length - 1; i >= 1; i--) chart.removePane(i)

  for (const { pane, line, def } of lineSet()) {
    // Captured now: the chart may call the autoscale provider after the props have moved on.
    const range = def?.range
    const common = {
      priceLineVisible: false,
      lastValueVisible: false,
      // The candle pane uses the instrument's price format; indicator panes their own scale.
      priceFormat:
        pane === 0
          ? { type: 'custom' as const, formatter: props.formatPrice, minMove: 0.01 }
          : line.kind === 'volume'
            ? { type: 'custom' as const, formatter: formatCompact, minMove: 1 }
            : {
                type: 'custom' as const,
                formatter: (value: number) => value.toFixed(range ? 0 : 2),
                minMove: 0.01,
              },
      ...(range
        ? {
            autoscaleInfoProvider: () => ({
              priceRange: { minValue: range.min, maxValue: range.max },
            }),
          }
        : {}),
    }
    const series =
      line.kind === 'histogram' || line.kind === 'volume'
        ? chart.addSeries(HistogramSeries, common, pane)
        : chart.addSeries(
            LineSeries,
            { ...common, lineWidth: 1, crosshairMarkerVisible: false },
            pane,
          )
    plotted.set(`${pane}:${line.id}`, series)
  }

  props.panes.forEach((def, i) => {
    const first = def.lines[0] && plotted.get(`${i + 1}:${def.lines[0].id}`)
    for (const level of def.levels ?? []) {
      first?.createPriceLine({
        price: level,
        color: resolveColor('--border-strong'),
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
      })
    }
  })
}

/** Applies height weights from props, unless they are what the chart already shows. */
function syncWeights() {
  if (!chart) return
  const weights = [props.mainWeight, ...props.panes.map((pane) => pane.weight)]
  const key = weights.join()
  if (key === appliedWeights) return
  appliedWeights = key
  chart.panes().forEach((pane, i) => pane.setStretchFactor(weights[i] ?? 1))
}

function applyTheme() {
  if (!chart || !candles) return
  chart.applyOptions(themedChartOptions())
  const up = resolveColor('--candle-up')
  const down = resolveColor('--candle-down')
  candles.applyOptions({
    // Hollow in work mode, where up and down are both grey (main.css).
    upColor: resolveColor('--candle-up-body'),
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
  if (!chart || !candles) return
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

  syncSeries()
  syncWeights()
  const histogramUp = resolveColor('--up', 0.55)
  const histogramDown = resolveColor('--down', 0.55)
  const volumeUp = resolveColor('--volume-up')
  const volumeDown = resolveColor('--volume-down')
  for (const { pane, line } of lineSet()) {
    const series = plotted.get(`${pane}:${line.id}`)
    if (!series) continue
    series.applyOptions({ color: resolveColor(line.color, pane === 0 ? overlayAlpha() : 1) })
    series.setData(
      bars.flatMap((bar, i) => {
        const value = line.values[i]
        if (value == null) return [{ time: time(bar.time) }]
        if (line.kind === 'volume') {
          return [
            { time: time(bar.time), value, color: bar.close >= bar.open ? volumeUp : volumeDown },
          ]
        }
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
  renderDrawing()
  scheduleLayout()
}

/** Made anew each time, which also keeps it on top of the overlays. */
function renderDrawing() {
  if (!chart) return
  for (const series of drawn) chart.removeSeries(series)
  drawn = []
  const { drawing, bars, reveal } = props
  for (const line of props.overlays) {
    plotted.get(`0:${line.id}`)?.applyOptions({ color: resolveColor(line.color, overlayAlpha()) })
  }
  if (!drawing || bars.length === 0) return
  const add = (values: readonly (number | null)[], isLevel: boolean) => {
    const series = chart!.addSeries(LineSeries, {
      color: resolveColor(isLevel ? '--foreground' : '--series-2'),
      lineWidth: 2,
      lineStyle: isLevel ? LineStyle.Dashed : LineStyle.Solid,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
      priceFormat: { type: 'custom', formatter: props.formatPrice, minMove: 0.01 },
    })
    series.setData(
      bars.flatMap((bar, i) => {
        const value = values[i]
        return value == null ? [] : [{ time: time(bar.time), value }]
      }),
    )
    // Quieter than the last price, beside which it often is.
    const end = isLevel ? values.findLast((value) => value !== null) : null
    if (end != null) {
      series.createPriceLine({
        price: end,
        lineVisible: false,
        axisLabelVisible: true,
        axisLabelColor: resolveColor('--border-strong'),
        axisLabelTextColor: resolveColor('--foreground'),
      })
    }
    drawn.push(series)
  }
  for (const line of drawing.lines) add(line, false)
  if (drawing.level) add(drawing.level, true)

  if (!reveal || reveal === revealed) return
  revealed = reveal
  const extent = extentOf([...drawing.lines, ...(drawing.level ? [drawing.level] : [])])
  const range = extent && rangeShowing(chart.timeScale().getVisibleLogicalRange(), extent)
  if (range) chart.timeScale().setVisibleLogicalRange(range)
}

// Pane positions settle after the chart's own layout pass, so they are read a frame later.
let layoutFrame = 0
let lastLayout = ''
function scheduleLayout() {
  cancelAnimationFrame(layoutFrame)
  layoutFrame = requestAnimationFrame(() => {
    if (!chart || !container.value) return
    const origin = container.value.getBoundingClientRect().top
    const boxes = chart.panes().map((pane) => {
      const element = pane.getHTMLElement()
      const rect = element?.getBoundingClientRect()
      return {
        top: Math.round((rect?.top ?? origin) - origin),
        height: Math.round(rect?.height ?? pane.getHeight()),
      }
    })
    const key = JSON.stringify(boxes)
    if (key === lastLayout) return
    lastLayout = key
    applyTopInset()
    emit('layout', boxes)
  })
}

/** After a divider drag, report the weights the chart now uses so they can be saved. */
function onPointerUp() {
  if (!chart) return
  const weights = chart.panes().map((pane) => pane.getStretchFactor())
  const key = weights.join()
  scheduleLayout()
  if (key === appliedWeights) return
  appliedWeights = key
  emit('resize', weights)
}

function onPointerMove(event: PointerEvent) {
  // Keeps overlay legends glued to their panes while a divider is dragged.
  if (event.buttons !== 0) scheduleLayout()
}

function onCrosshairMove(param: MouseEventParams) {
  if (!param.point || param.logical === undefined) return emit('hover', null)
  const index = Math.round(param.logical)
  emit('hover', index >= 0 && index < props.bars.length ? index : null)
}

/** Scale margins are fractions of the candle pane, so the legend's px height is converted. */
function applyTopInset() {
  if (!candles || !chart) return
  const height = Math.max(chart.panes()[0]?.getHeight() ?? 0, 1)
  const top = Math.min(0.45, ((props.topInset ?? 0) + 8) / height)
  candles.priceScale().applyOptions({ scaleMargins: { top, bottom: 0.05 } })
}

onMounted(() => {
  const format = marketTimeFormat(props.timeZone, props.intraday)
  const themed = themedChartOptions()
  chart = markRaw(
    createChart(container.value!, {
      ...themed,
      autoSize: true,
      // No global priceFormatter: it would also format the indicator panes' axes as prices.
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
  chart.subscribeCrosshairMove(onCrosshairMove)
  stopThemeWatch = onThemeChange(applyTheme)
  resizeObserver = new ResizeObserver(scheduleLayout)
  resizeObserver.observe(container.value!)
  applyTopInset()
  applyTheme()
})

watch(() => [props.bars, props.overlays, props.panes, props.mainWeight, props.viewKey], render)
watch(() => [props.drawing, props.reveal], renderDrawing)
watch(() => props.topInset, applyTopInset)

onBeforeUnmount(() => {
  cancelAnimationFrame(layoutFrame)
  resizeObserver?.disconnect()
  stopThemeWatch?.()
  chart?.unsubscribeCrosshairMove(onCrosshairMove)
  chart?.remove()
  chart = candles = null
  drawn = []
  plotted.clear()
})
</script>

<template>
  <div
    ref="container"
    class="isolate h-full w-full"
    @pointerup="onPointerUp"
    @pointermove="onPointerMove"
  />
</template>
