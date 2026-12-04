<script setup lang="ts">
import type { UTCTimestamp } from 'lightweight-charts'
import { computed, ref, watch } from 'vue'

import type { CandlePeriod } from '@/domain/candle'
import type { InstrumentId } from '@/domain/instrument'
import { marketOf, sessionBounds } from '@/domain/market'
import type { Quote } from '@/domain/quote'
import { useCandles } from '@/queries/candles'
import { useSettings } from '@/stores/settings'
import CandleChart from '@/ui/chart/CandleChart.vue'
import IntradayChart from '@/ui/chart/IntradayChart.vue'
import { marketTimeFormat } from '@/ui/chart/time'
import { cn } from '@/ui/cn'
import {
  formatCompact,
  formatPercent,
  formatPriceOf,
  priceFormatterOf,
  trendClass,
} from '@/ui/format'

import IndicatorMenu from './IndicatorMenu.vue'
import { resolveOverlays, resolvePane } from './indicators'

const props = defineProps<{ instrumentId: InstrumentId; quote?: Quote }>()

// Native Yahoo periods (data-sources.md §2.1). Minute ranges reach back 1 week to ~3.5 months.
const RANGES: { label: string; period: CandlePeriod }[] = [
  { label: '分時', period: '1m' },
  { label: '5分', period: '5m' },
  { label: '15分', period: '15m' },
  { label: '60分', period: '60m' },
  { label: '日', period: 'd' },
  { label: '週', period: 'w' },
  { label: '月', period: 'm' },
]

const range = ref(RANGES[0]!)
const isIntraday = computed(() => range.value.period === '1m')

const candles = useCandles(
  () => [props.instrumentId],
  () => range.value.period,
)
// While another period loads, placeholder data belongs to the previous period: show nothing.
const bars = computed(() =>
  candles.isPlaceholderData.value ? [] : (candles.data.value?.[props.instrumentId] ?? []),
)
const market = computed(() => marketOf(props.instrumentId))
const priceFormatter = computed(() => priceFormatterOf(props.instrumentId))
const price = (value: number | null | undefined) => formatPriceOf(props.instrumentId, value)

const session = computed(() => {
  const last = bars.value.at(-1)
  const bounds = last ? sessionBounds(market.value, new Date(last.time * 1000)) : null
  return bounds && { start: bounds.start.getTime() / 1000, end: bounds.end.getTime() / 1000 }
})

// Only the indicators that are switched on are computed, and only for candle periods.
const settings = useSettings()
const overlayDefs = computed(() => resolveOverlays(settings.settings.value?.chartOverlays ?? null))
const paneDef = computed(() => resolvePane(settings.settings.value?.chartPane ?? null))
const overlays = computed(() =>
  isIntraday.value ? [] : overlayDefs.value.flatMap((indicator) => indicator.compute(bars.value)),
)
const pane = computed(() => {
  const def = paneDef.value
  if (isIntraday.value || !def) return null
  return { lines: def.compute(bars.value), range: def.range, levels: def.levels, label: def.label }
})

// Legend follows the crosshair; without one it shows the latest bar.
const hovered = ref<number | null>(null)
watch([() => props.instrumentId, range], () => (hovered.value = null))
const legendIndex = computed(() => hovered.value ?? bars.value.length - 1)
const legendBar = computed(() => bars.value[legendIndex.value])
const legendTime = computed(() => {
  const bar = legendBar.value
  if (!bar) return ''
  const intradayBars = range.value.period.endsWith('m') && range.value.period !== 'm'
  return marketTimeFormat(market.value.timeZone, intradayBars).timeFormatter(
    bar.time as UTCTimestamp,
  )
})
const legendFields = computed(() => {
  const bar = legendBar.value
  if (!bar) return []
  // Coloured against the previous close, like the quote stats.
  const previous = bars.value[legendIndex.value - 1]?.close ?? bar.open
  const tone = (value: number) => trendClass(value - previous)
  return [
    { label: '開', value: price(bar.open), tone: tone(bar.open) },
    { label: '高', value: price(bar.high), tone: tone(bar.high) },
    { label: '低', value: price(bar.low), tone: tone(bar.low) },
    { label: '收', value: price(bar.close), tone: tone(bar.close) },
    { label: '量', value: formatCompact(bar.volume), tone: '' },
  ]
})
// Moving-average deductions describe the next bar, so they are shown for the latest bar only.
const latestClose = computed(() => bars.value.at(-1)?.close ?? null)
const showDeduction = computed(() => hovered.value === null)

// Intraday: the minute under the crosshair (or the latest), against the previous close.
const hoveredTime = ref<number | null>(null)
watch([() => props.instrumentId, range], () => (hoveredTime.value = null))
const intradayLegend = computed(() => {
  const list = bars.value
  const bar =
    (hoveredTime.value !== null && list.find((b) => b.time === hoveredTime.value)) || list.at(-1)
  if (!bar) return null
  const base = props.quote?.prevClose ?? null
  const move = base === null ? null : bar.close - base
  return {
    time: marketTimeFormat(market.value.timeZone, true).timeFormatter(bar.time as UTCTimestamp),
    price: price(bar.close),
    tone: trendClass(move),
    change: base === null || move === null ? '—' : formatPercent(move / base),
    volume: formatCompact(bar.volume),
  }
})

const valueAt = (values: readonly (number | null)[]) => values[legendIndex.value] ?? null
const formatIndicator = (value: number | null) => (value === null ? '—' : value.toFixed(2))
</script>

<template>
  <section class="border-y">
    <nav class="flex h-10 items-center gap-1 px-3" aria-label="週期">
      <button
        v-for="r in RANGES"
        :key="r.period"
        type="button"
        :aria-pressed="r === range"
        :class="
          cn(
            'h-6 rounded-md px-2 text-xs transition-colors',
            r === range
              ? 'bg-accent font-medium text-foreground'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground',
          )
        "
        @click="range = r"
      >
        {{ r.label }}
      </button>
      <div class="flex-1" />
      <IndicatorMenu v-if="!isIntraday" />
    </nav>

    <template v-if="!isIntraday">
      <!-- Bar under the crosshair (or the latest), then the overlay values. -->
      <div class="flex h-5 items-center gap-x-2 overflow-hidden px-3 text-2xs whitespace-nowrap">
        <template v-if="legendBar">
          <span class="text-subtle-foreground">{{ legendTime }}</span>
          <span v-for="field in legendFields" :key="field.label" class="inline-flex gap-1">
            <span class="text-subtle-foreground">{{ field.label }}</span>
            <span :class="field.tone">{{ field.value }}</span>
          </span>
        </template>
      </div>
      <div class="flex min-h-5 flex-wrap items-center gap-x-3 px-3 text-2xs whitespace-nowrap">
        <span v-for="line in overlays" :key="line.id" class="inline-flex gap-1">
          <span :style="{ color: `var(${line.color})` }">
            {{ line.label }} {{ price(valueAt(line.values)) }}
          </span>
          <span
            v-if="showDeduction && line.deduction != null && latestClose !== null"
            :class="trendClass(latestClose - line.deduction)"
            :title="`扣抵值：下一根 K 棒收盤高於 ${price(line.deduction)}，${line.label} 就會上升`"
          >
            扣 {{ price(line.deduction) }}
          </span>
        </span>
      </div>
    </template>

    <div
      v-else
      class="flex h-5 items-center gap-x-2 overflow-hidden px-3 text-2xs whitespace-nowrap"
    >
      <template v-if="intradayLegend">
        <span class="text-subtle-foreground">{{ intradayLegend.time }}</span>
        <span class="inline-flex gap-1">
          <span class="text-subtle-foreground">價</span>
          <span :class="intradayLegend.tone">{{ intradayLegend.price }}</span>
          <span :class="intradayLegend.tone">{{ intradayLegend.change }}</span>
        </span>
        <span class="inline-flex gap-1">
          <span class="text-subtle-foreground">量</span>{{ intradayLegend.volume }}
        </span>
      </template>
    </div>

    <div :class="pane ? 'h-80' : 'h-56'">
      <template v-if="bars.length > 0">
        <IntradayChart
          v-if="isIntraday && session"
          :bars="bars"
          :prev-close="quote?.prevClose ?? null"
          :start="session.start"
          :end="session.end"
          :time-zone="market.timeZone"
          :format-price="priceFormatter"
          @hover="hoveredTime = $event"
        />
        <CandleChart
          v-else-if="!isIntraday"
          :key="range.period"
          :bars="bars"
          :overlays="overlays"
          :pane="pane"
          :time-zone="market.timeZone"
          :intraday="range.period.endsWith('m') && range.period !== 'm'"
          :format-price="priceFormatter"
          :view-key="`${instrumentId}:${range.period}`"
          @hover="hovered = $event"
        />
      </template>
      <p v-else class="flex h-full items-center justify-center text-xs text-muted-foreground">
        {{
          candles.isError.value
            ? '無法取得走勢'
            : candles.isFetching.value
              ? '載入中…'
              : '尚無走勢資料'
        }}
      </p>
    </div>

    <div
      v-if="pane"
      class="flex h-5 items-center gap-x-3 overflow-hidden px-3 text-2xs whitespace-nowrap"
    >
      <span class="font-medium text-muted-foreground">{{ pane.label }}</span>
      <span
        v-for="line in pane.lines"
        :key="line.id"
        :style="line.kind === 'histogram' ? undefined : { color: `var(${line.color})` }"
        :class="line.kind === 'histogram' ? trendClass(valueAt(line.values)) : undefined"
      >
        {{ line.label }} {{ formatIndicator(valueAt(line.values)) }}
      </span>
    </div>
    <p class="flex h-7 items-center justify-end px-3 text-2xs text-subtle-foreground">
      圖表：<a
        href="https://www.tradingview.com/"
        target="_blank"
        rel="noopener"
        class="underline underline-offset-2 hover:text-foreground"
        >TradingView Lightweight Charts</a
      >
    </p>
  </section>
</template>
