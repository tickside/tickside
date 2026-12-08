<script setup lang="ts">
import { computed, ref } from 'vue'

import { TAIEX, TX_NEAR } from '@tickside/core/domain/instrument'
import { useFuturesPositioning } from '@/queries/market-chips'
import { useQuotes } from '@/queries/quotes'
import { formatPriceOf, formatSigned, trendClass } from '@/ui/format'
import BaselineSparkline from '@/ui/sparkline/BaselineSparkline.vue'

import ChipsState from './ChipsState.vue'
import {
  formatChangeStreak,
  formatCount,
  formatPercentile,
  formatSignedCount,
  shortDate,
} from './chips-format'
import { CHIPS_GRID as grid, CHIPS_SUBHEADING } from './grid'
import PostCloseHeading from './PostCloseHeading.vue'

/**
 * 台指期 institutional positions: the latest day, how the net open interest moved over 1, 5 and
 * 20 days, and a year of it per group with today's percentile. The year charts share a crosshair:
 * pointing at one shows every group's net on that day in the percentile column. Below, the live
 * futures basis from the quotes the page already polls.
 */
/** `compact`: a half zone of the detail page, the first table only (ADR 0017). */
const props = defineProps<{ compact?: boolean }>()

const positioning = useFuturesPositioning()
// One of the pair is the page's own instrument, so this adds a single quote request per poll.
// Only while the basis is on screen: the compact table does not show it.
const quotes = useQuotes(() => (props.compact ? [] : [TAIEX, TX_NEAR]))

const GROUPS = [
  { key: 'foreign', label: '外資' },
  { key: 'trust', label: '投信' },
  { key: 'dealer', label: '自營商' },
] as const

const view = computed(() => positioning.data.value)
const yearSeries = computed(() => {
  const series = view.value?.series ?? []
  return Object.fromEntries(GROUPS.map(({ key }) => [key, series.map((p) => p[key])])) as Record<
    (typeof GROUPS)[number]['key'],
    number[]
  >
})

const hovered = ref<number | null>(null)
const hoveredPoint = computed(() =>
  hovered.value === null ? null : (view.value?.series[hovered.value] ?? null),
)

const basis = computed(() => {
  const spot = quotes.data.value[TAIEX]?.price
  const tx = quotes.data.value[TX_NEAR]?.price
  return spot == null || tx == null ? null : { tx, spot, value: tx - spot }
})

/** Each chart has its own scale; the label states its year's range in words. */
const yearRange = (values: readonly number[]) =>
  values.length === 0
    ? ''
    : `一年最低 ${formatSignedCount(Math.min(...values))} 口、最高 ${formatSignedCount(Math.max(...values))} 口`

const historyFrom = computed(() => {
  const from = view.value?.summary.historyFrom
  return from ? `${from.slice(0, 4)}/${shortDate(from)}` : ''
})
</script>

<template>
  <section aria-labelledby="market-futures">
    <PostCloseHeading
      id="market-futures"
      title="台指期法人"
      :note="view ? { date: shortDate(view.summary.date), note: null, late: false } : null"
    />
    <template v-if="view">
      <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
        <span>單位 口</span>
        <span class="text-right">交易淨額</span>
        <span class="text-right">多單</span>
        <span class="text-right">空單</span>
        <span class="text-right">未平倉淨額</span>
      </div>
      <div v-for="g in GROUPS" :key="g.key" :class="grid" class="h-6 text-xs">
        <span class="text-muted-foreground">{{ g.label }}</span>
        <span class="text-right" :class="trendClass(view.latest[g.key].tradedNet)">
          {{ formatSignedCount(view.latest[g.key].tradedNet) }}
        </span>
        <span class="text-right">{{ formatCount(view.latest[g.key].openLong) }}</span>
        <span class="text-right">{{ formatCount(view.latest[g.key].openShort) }}</span>
        <span class="text-right font-medium" :class="trendClass(view.latest[g.key].openNet)">
          {{ formatSignedCount(view.latest[g.key].openNet) }}
        </span>
      </div>

      <template v-if="!compact">
        <h3 :class="CHIPS_SUBHEADING" class="mt-1">未平倉淨額增減</h3>
        <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
          <span>單位 口</span>
          <span class="text-right">1 日</span>
          <span class="text-right">5 日</span>
          <span class="text-right">20 日</span>
          <span class="text-right">連續</span>
        </div>
        <div v-for="g in GROUPS" :key="g.key" :class="grid" class="h-6 text-xs">
          <span class="text-muted-foreground">{{ g.label }}</span>
          <span
            v-for="(change, i) in [
              view.summary[g.key].openNetChange1,
              view.summary[g.key].openNetChange5,
              view.summary[g.key].openNetChange20,
            ]"
            :key="i"
            class="text-right"
            :class="trendClass(change)"
          >
            {{ formatSignedCount(change) }}
          </span>
          <span class="text-right text-muted-foreground">
            {{ formatChangeStreak(view.summary[g.key].changeStreak) }}
          </span>
        </div>

        <h3 :class="CHIPS_SUBHEADING" class="mt-1">未平倉淨額近一年</h3>
        <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
          <span class="col-span-4">單位 口</span>
          <span class="text-right" :class="hoveredPoint && 'text-foreground'">
            {{ hoveredPoint ? shortDate(hoveredPoint.date) : '一年分位' }}
          </span>
        </div>
        <div v-for="g in GROUPS" :key="g.key" :class="grid" class="h-8 text-xs">
          <span class="text-muted-foreground">{{ g.label }}</span>
          <div
            class="col-span-3 h-6"
            role="img"
            :aria-label="`${g.label}近一年未平倉淨額，${yearRange(yearSeries[g.key])}，目前一年分位 ${formatPercentile(view.summary[g.key].percentile)}`"
          >
            <BaselineSparkline
              :values="yearSeries[g.key]"
              :highlight="hovered"
              @hover="hovered = $event"
            />
          </div>
          <span v-if="hoveredPoint" class="text-right" :class="trendClass(hoveredPoint[g.key])">
            {{ formatSignedCount(hoveredPoint[g.key]) }}
          </span>
          <span v-else class="text-right">{{
            formatPercentile(view.summary[g.key].percentile)
          }}</span>
        </div>
        <p class="px-3 pt-1 text-2xs text-subtle-foreground">
          多單、空單是未平倉口數。走勢圖是 {{ historyFrom }} 起
          {{ view.summary.historyDays }} 個交易日，各列刻度不同、都含零軸；分位 0%
          是這段期間最空、100% 是最多。指向圖表看當天的淨額。
        </p>
      </template>
    </template>
    <ChipsState
      v-else
      :pending="positioning.isPending.value"
      :error="positioning.error.value"
      error-title="無法取得期貨法人資料"
      empty="期交所沒有台指期的法人資料"
      :rows="3"
      @retry="positioning.refetch()"
    />

    <!-- Live, unlike the positions above: its own sub-heading so their date does not cover it. -->
    <template v-if="basis && !compact">
      <h3 :class="CHIPS_SUBHEADING" class="mt-2">期現價差</h3>
      <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
        <span class="col-span-2">單位 點</span>
        <span class="text-right">台指期近月</span>
        <span class="text-right">加權指數</span>
        <span class="text-right">價差</span>
      </div>
      <div :class="grid" class="h-6 text-xs">
        <span class="col-span-2 text-muted-foreground">即時</span>
        <span class="text-right">{{ formatPriceOf(TX_NEAR, basis.tx) }}</span>
        <span class="text-right">{{ formatPriceOf(TAIEX, basis.spot) }}</span>
        <span class="text-right font-medium">{{ formatSigned(basis.value) }}</span>
      </div>
    </template>
  </section>
</template>
