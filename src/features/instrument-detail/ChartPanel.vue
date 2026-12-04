<script setup lang="ts">
import { computed, ref } from 'vue'

import { sma } from '@/compute/indicators'
import type { CandlePeriod } from '@/domain/candle'
import type { InstrumentId } from '@/domain/instrument'
import { marketOf, sessionBounds } from '@/domain/market'
import type { Quote } from '@/domain/quote'
import { useCandles } from '@/queries/candles'
import CandleChart, { type ChartOverlay } from '@/ui/chart/CandleChart.vue'
import IntradayChart from '@/ui/chart/IntradayChart.vue'
import { cn } from '@/ui/cn'
import { formatPriceOf, priceFormatterOf } from '@/ui/format'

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
const MOVING_AVERAGES = [
  { period: 5, color: '--series-1' },
  { period: 10, color: '--series-2' },
  { period: 20, color: '--series-3' },
  { period: 60, color: '--series-4' },
] as const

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

const session = computed(() => {
  const last = bars.value.at(-1)
  const bounds = last ? sessionBounds(market.value, new Date(last.time * 1000)) : null
  return bounds && { start: bounds.start.getTime() / 1000, end: bounds.end.getTime() / 1000 }
})

const overlays = computed<ChartOverlay[]>(() => {
  if (isIntraday.value) return []
  const closes = bars.value.map((bar) => bar.close)
  return MOVING_AVERAGES.map(({ period, color }) => ({
    id: `ma${period}`,
    color,
    values: sma(closes, period),
  }))
})

/** Latest value of each average, for the legend. */
const legend = computed(() =>
  overlays.value.map((overlay, i) => ({
    label: `MA${MOVING_AVERAGES[i]!.period}`,
    color: overlay.color,
    value: overlay.values.at(-1) ?? null,
  })),
)
</script>

<template>
  <section class="rounded-md border bg-surface p-2">
    <nav class="mb-1 flex gap-0.5">
      <button
        v-for="r in RANGES"
        :key="r.period"
        type="button"
        :class="
          cn(
            'rounded px-1.5 py-0.5 text-xs',
            r === range
              ? 'bg-accent text-accent-foreground'
              : 'text-muted-foreground hover:bg-accent',
          )
        "
        @click="range = r"
      >
        {{ r.label }}
      </button>
    </nav>
    <div v-if="!isIntraday" class="mb-1 flex flex-wrap gap-x-2 text-2xs tabular-nums">
      <span v-for="item in legend" :key="item.label" :style="{ color: `var(${item.color})` }">
        {{ item.label }} {{ formatPriceOf(instrumentId, item.value) }}
      </span>
    </div>
    <div class="h-52">
      <template v-if="bars.length > 0">
        <IntradayChart
          v-if="isIntraday && session"
          :bars="bars"
          :prev-close="quote?.prevClose ?? null"
          :start="session.start"
          :end="session.end"
          :time-zone="market.timeZone"
          :format-price="priceFormatter"
        />
        <CandleChart
          v-else-if="!isIntraday"
          :key="range.period"
          :bars="bars"
          :overlays="overlays"
          :time-zone="market.timeZone"
          :intraday="range.period.endsWith('m') && range.period !== 'm'"
          :format-price="priceFormatter"
          :view-key="`${instrumentId}:${range.period}`"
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
    <p class="mt-1 text-right text-2xs text-subtle-foreground">
      圖表：<a href="https://www.tradingview.com/" target="_blank" rel="noopener" class="underline"
        >TradingView Lightweight Charts</a
      >
    </p>
  </section>
</template>
