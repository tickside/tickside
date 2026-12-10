<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { useQuarterlyResults } from '@/queries/company-history'

import ChipsState from '../chips/ChipsState.vue'
import { CHIPS_GRID as grid, CHIPS_MORE } from '../chips/grid'
import PostCloseHeading from '../chips/PostCloseHeading.vue'
import {
  type Change,
  formatDollars,
  quarterLabel,
  quarterRows,
  trendText,
  yearToDate,
} from './fundamentals-format'
import HistoryBars from './HistoryBars.vue'

/**
 * 基本〔獲利〕: each quarter's own EPS from Yahoo (20 quarters), the trailing four and the year so
 * far, 8 quarters as bars on a zero line (a loss hangs below), then the quarters with their
 * changes; across a loss the change is written as 轉盈 / 轉虧 / 續虧, not a percentage.
 */
const props = defineProps<{ instrumentId: InstrumentId }>()

const query = useQuarterlyResults(() => props.instrumentId)
const results = computed(() => query.data.value ?? [])
const all = computed(() => quarterRows(results.value))
const latest = computed(() => all.value[0] ?? null)
const ytd = computed(() => yearToDate(results.value))

const recent = computed(() => all.value.slice(0, 8).toReversed())
const hovered = ref<number | null>(null)
const active = computed(() => hovered.value ?? recent.value.length - 1)
const shown = computed(() => recent.value[active.value] ?? null)

const SHORT = 8
const expanded = ref(false)
watch(
  () => props.instrumentId,
  () => {
    expanded.value = false
    hovered.value = null
  },
)
const rows = computed(() => (expanded.value ? all.value : all.value.slice(0, SHORT)))
const yearOf = (quarter: string) => quarter.slice(0, 4)
/**
 * Changes take the up/down colours (owner 2026-12-10): 轉盈 up, 轉虧 down; 續虧 is a reading, not a
 * figure, so it is quieter than the numbers around it.
 */
const tone = (change: Change) =>
  change.text === '續虧' ? 'text-muted-foreground' : trendText(change.trend)

const summary = computed(() => {
  const first = recent.value[0]
  const last = recent.value.at(-1)
  const eps = recent.value.map((q) => q.eps).filter((e) => e !== null)
  if (!first || !last || eps.length === 0) return ''
  return (
    `每股盈餘長條圖，${quarterLabel(first.quarter)} 到 ${quarterLabel(last.quarter)}，` +
    `最低 ${formatDollars(Math.min(...eps))}、最高 ${formatDollars(Math.max(...eps))} 元`
  )
})
</script>

<template>
  <section aria-labelledby="fund-earnings">
    <PostCloseHeading
      id="fund-earnings"
      title="每股盈餘（EPS）"
      :note="latest ? { date: quarterLabel(latest.quarter), note: null, late: false } : null"
    />
    <template v-if="all.length > 0">
      <dl class="grid grid-cols-2 gap-x-6 gap-y-1.5 px-3 pb-2 text-xs @[30rem]:grid-cols-4">
        <div class="flex justify-between gap-2">
          <dt class="text-muted-foreground">近四季</dt>
          <dd>{{ formatDollars(latest?.trailing ?? null) }} 元</dd>
        </div>
        <div v-if="ytd" class="flex justify-between gap-2">
          <dt class="truncate text-muted-foreground">{{ ytd.label }}</dt>
          <dd class="shrink-0">{{ formatDollars(ytd.eps) }} 元</dd>
        </div>
      </dl>
      <div class="flex h-6 items-center gap-2 px-3 text-2xs whitespace-nowrap">
        <span :class="hovered === null ? 'text-subtle-foreground' : 'text-foreground'">{{
          shown ? quarterLabel(shown.quarter) : ''
        }}</span>
        <template v-if="shown">
          <span class="text-foreground">EPS {{ formatDollars(shown.eps) }} 元</span>
          <span class="truncate text-muted-foreground"
            >季增 <span :class="tone(shown.qoq)">{{ shown.qoq.text }}</span> · 年增
            <span :class="tone(shown.yoy)">{{ shown.yoy.text }}</span></span
          >
        </template>
      </div>
      <div class="h-12 px-3" role="img" :aria-label="summary">
        <HistoryBars
          :values="recent.map((q) => q.eps)"
          :trends="recent.map((q) => q.yoy.trend)"
          :active="active"
          @hover="hovered = $event"
        />
      </div>

      <div :class="grid" class="mt-2 h-6 text-2xs text-subtle-foreground">
        <span>單位 元</span>
        <span class="text-right">EPS</span>
        <span class="text-right">季增</span>
        <span class="text-right">年增</span>
        <span class="text-right">近四季</span>
      </div>
      <template v-for="(row, i) in rows" :key="row.quarter">
        <div
          v-if="i === 0 || yearOf(row.quarter) !== yearOf(rows[i - 1]!.quarter)"
          class="flex h-6 items-end px-3 pb-0.5 text-2xs font-medium text-subtle-foreground"
        >
          {{ yearOf(row.quarter) }}
        </div>
        <div :class="grid" class="h-6 text-xs">
          <span class="text-muted-foreground">{{ row.quarter.slice(5) }}</span>
          <span class="text-right">{{ formatDollars(row.eps) }}</span>
          <span class="text-right" :class="tone(row.qoq)">{{ row.qoq.text }}</span>
          <span class="text-right" :class="tone(row.yoy)">{{ row.yoy.text }}</span>
          <span class="text-right">{{ formatDollars(row.trailing) }}</span>
        </div>
      </template>
      <button
        v-if="all.length > SHORT"
        type="button"
        :class="CHIPS_MORE"
        @click="expanded = !expanded"
      >
        {{ expanded ? `只看近 ${SHORT} 季` : `顯示近 ${all.length} 季` }}
      </button>
      <p class="px-3 pt-2 pb-3 text-2xs text-subtle-foreground">
        EPS 是單季的，不是累計；季增、年增是 EPS
        的變化，前後有一季虧損時寫成轉盈、轉虧或續虧。長條用漲、跌的顏色標出那一季年增的正負，轉盈、轉虧也算，續虧不上色。來自
        Yahoo 股市。
      </p>
    </template>
    <ChipsState
      v-else
      :pending="query.isPending.value"
      :error="query.error.value"
      error-title="無法取得每股盈餘"
      empty="Yahoo 沒有這檔的季報"
      :rows="5"
      @retry="query.refetch()"
    />
  </section>
</template>
