<script setup lang="ts">
import {
  BaselineSeries,
  createChart,
  HistogramSeries,
  type IChartApi,
  type ISeriesApi,
  type MouseEventParams,
  type UTCTimestamp,
} from 'lightweight-charts'
import { markRaw, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { themedChartOptions } from './base-options'
import { onThemeChange, resolveColor } from './colors'
import { marketTimeFormat } from './time'

/**
 * Intraday price line around the previous close (red above, green below by default tokens) with
 * volume underneath, on the full session's time scale so a session in progress stays partial.
 */
const props = defineProps<{
  bars: readonly { time: number; close: number; volume: number }[]
  prevClose: number | null
  /** Session bounds, epoch seconds. */
  start: number
  end: number
  timeZone: string
  formatPrice: (price: number) => string
}>()

/** Bar time (epoch seconds) under the crosshair; `null` off the data or when the pointer leaves. */
const emit = defineEmits<{ hover: [time: number | null] }>()

const container = ref<HTMLDivElement>()
let chart: IChartApi | null = null
let price: ISeriesApi<'Baseline'> | null = null
let volume: ISeriesApi<'Histogram'> | null = null
let stopThemeWatch: (() => void) | null = null

const STEP = 60

function applyTheme() {
  if (!chart || !price) return
  chart.applyOptions(themedChartOptions())
  price.applyOptions({
    topLineColor: resolveColor('--up'),
    topFillColor1: resolveColor('--up', 0.25),
    topFillColor2: resolveColor('--up', 0.02),
    bottomLineColor: resolveColor('--down'),
    bottomFillColor1: resolveColor('--down', 0.02),
    bottomFillColor2: resolveColor('--down', 0.25),
  })
  render()
}

function render() {
  if (!chart || !price || !volume) return
  const bars = props.bars.filter((bar) => bar.time >= props.start && bar.time <= props.end)
  const base = props.prevClose ?? bars[0]?.close ?? 0
  price.applyOptions({ baseValue: { type: 'price', price: base } })

  const points: ({ time: UTCTimestamp; value: number } | { time: UTCTimestamp })[] = bars.map(
    (bar) => ({ time: bar.time as UTCTimestamp, value: bar.close }),
  )
  // Whitespace up to the session end keeps the x axis at full-session width.
  const last = bars.at(-1)?.time ?? props.start - STEP
  for (let t = last + STEP; t <= props.end; t += STEP) points.push({ time: t as UTCTimestamp })
  if (points.length === 0) points.push({ time: props.start as UTCTimestamp })
  price.setData(points)

  const up = resolveColor('--volume-up')
  const down = resolveColor('--volume-down')
  volume.setData(
    bars.map((bar, i) => ({
      time: bar.time as UTCTimestamp,
      value: bar.volume,
      color: bar.close >= (bars[i - 1]?.close ?? base) ? up : down,
    })),
  )
  // fitContent() ignores trailing whitespace; pin the logical range to the whole session instead.
  chart.timeScale().setVisibleLogicalRange({ from: 0, to: points.length - 1 })
}

onMounted(() => {
  const time = marketTimeFormat(props.timeZone, true)
  const themed = themedChartOptions()
  chart = markRaw(
    createChart(container.value!, {
      ...themed,
      autoSize: true,
      handleScale: false,
      handleScroll: false,
      localization: { priceFormatter: props.formatPrice, timeFormatter: time.timeFormatter },
      // The futures night session is 840 one-minute slots: at the default 0.5 px minimum it
      // needs 420 px, wider than the popup's chart, and the first hours fell off the left edge.
      timeScale: {
        ...themed.timeScale,
        tickMarkFormatter: time.tickMarkFormatter,
        minBarSpacing: 0.05,
      },
    }),
  )
  price = chart.addSeries(BaselineSeries, {
    lineWidth: 1,
    priceLineVisible: false,
    lastValueVisible: true,
  })
  volume = chart.addSeries(HistogramSeries, {
    priceScaleId: 'volume',
    priceFormat: { type: 'volume' },
    priceLineVisible: false,
    lastValueVisible: false,
  })
  chart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } })
  price.priceScale().applyOptions({ scaleMargins: { top: 0.1, bottom: 0.25 } })
  chart.subscribeCrosshairMove(onCrosshairMove)
  stopThemeWatch = onThemeChange(applyTheme)
  applyTheme()
})

watch(() => [props.bars, props.prevClose, props.start, props.end], render)

function onCrosshairMove(param: MouseEventParams) {
  const hasData = price !== null && param.point !== undefined && param.seriesData.has(price)
  emit('hover', hasData && typeof param.time === 'number' ? param.time : null)
}

onBeforeUnmount(() => {
  chart?.unsubscribeCrosshairMove(onCrosshairMove)
  stopThemeWatch?.()
  chart?.remove()
  chart = price = volume = null
})
</script>

<template>
  <div ref="container" class="isolate h-full w-full" />
</template>
