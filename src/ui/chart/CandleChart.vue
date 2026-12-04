<script setup lang="ts">
import {
  CandlestickSeries,
  createChart,
  HistogramSeries,
  LineSeries,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts'
import { markRaw, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { themedChartOptions } from './base-options'
import { onThemeChange, resolveColor } from './colors'
import { marketTimeFormat } from './time'

export interface ChartOverlay {
  id: string
  /** Design token for the line colour, e.g. `--series-1`. */
  color: `--${string}`
  /** Aligned with `bars`; `null` where the indicator has no value yet. */
  values: readonly (number | null)[]
}

/**
 * Candlesticks with volume and line overlays (moving averages…). Scroll and zoom are enabled;
 * the visible range resets only when `viewKey` changes (another instrument or period), not on
 * every data refresh, so polling never yanks the user's zoom.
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
  overlays: readonly ChartOverlay[]
  timeZone: string
  /** Minute bars show times on the axis; daily and longer show dates. */
  intraday: boolean
  formatPrice: (price: number) => string
  viewKey: string
  /** Bars visible after a reset. */
  initialBars?: number
}>()

const container = ref<HTMLDivElement>()
let chart: IChartApi | null = null
let candles: ISeriesApi<'Candlestick'> | null = null
let volume: ISeriesApi<'Histogram'> | null = null
const lines = new Map<string, ISeriesApi<'Line'>>()
let stopThemeWatch: (() => void) | null = null
let shownKey = ''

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
  for (const overlay of props.overlays)
    lines.get(overlay.id)?.applyOptions({ color: resolveColor(overlay.color) })
  render()
}

function syncLines() {
  if (!chart) return
  const wanted = new Set(props.overlays.map((o) => o.id))
  for (const [id, series] of lines) {
    if (!wanted.has(id)) {
      chart.removeSeries(series)
      lines.delete(id)
    }
  }
  for (const overlay of props.overlays) {
    if (lines.has(overlay.id)) continue
    lines.set(
      overlay.id,
      chart.addSeries(LineSeries, {
        color: resolveColor(overlay.color),
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      }),
    )
  }
}

function render() {
  if (!chart || !candles || !volume) return
  const bars = props.bars
  candles.setData(
    bars.map((bar) => ({
      time: bar.time as UTCTimestamp,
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
      time: bar.time as UTCTimestamp,
      value: bar.volume,
      color: bar.close >= bar.open ? up : down,
    })),
  )
  syncLines()
  for (const overlay of props.overlays) {
    lines.get(overlay.id)?.setData(
      bars.flatMap((bar, i) => {
        const value = overlay.values[i]
        return value == null ? [] : [{ time: bar.time as UTCTimestamp, value }]
      }),
    )
  }
  if (shownKey !== props.viewKey && bars.length > 0) {
    shownKey = props.viewKey
    const count = props.initialBars ?? 90
    chart.timeScale().setVisibleLogicalRange({ from: bars.length - count, to: bars.length + 2 })
  }
}

onMounted(() => {
  const time = marketTimeFormat(props.timeZone, props.intraday)
  const themed = themedChartOptions()
  chart = markRaw(
    createChart(container.value!, {
      ...themed,
      autoSize: true,
      localization: { priceFormatter: props.formatPrice, timeFormatter: time.timeFormatter },
      timeScale: {
        ...themed.timeScale,
        timeVisible: props.intraday,
        tickMarkFormatter: time.tickMarkFormatter,
      },
    }),
  )
  candles = chart.addSeries(CandlestickSeries, { priceLineVisible: false })
  volume = chart.addSeries(HistogramSeries, {
    priceScaleId: 'volume',
    priceFormat: { type: 'volume' },
    priceLineVisible: false,
    lastValueVisible: false,
  })
  chart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } })
  candles.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.25 } })
  stopThemeWatch = onThemeChange(applyTheme)
  applyTheme()
})

watch(() => [props.bars, props.overlays, props.viewKey], render)

onBeforeUnmount(() => {
  stopThemeWatch?.()
  chart?.remove()
  chart = candles = volume = null
  lines.clear()
})
</script>

<template>
  <div ref="container" class="h-full w-full" />
</template>
