<script setup lang="ts">
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, ref, watch } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import { useMarketCalendars } from '@/queries/calendars'
import { useMonthlyRevenue } from '@/queries/company-history'

import ChipsState from '../chips/ChipsState.vue'
import { CHIPS_GRID as grid, CHIPS_MORE } from '../chips/grid'
import PostCloseHeading from '../chips/PostCloseHeading.vue'
import {
  formatGrowth,
  growthTrend,
  monthLabel,
  moneyUnit,
  nextRevenue,
  trendText,
} from './fundamentals-format'
import HistoryBars from './HistoryBars.vue'

/**
 * 基本〔營收〕: monthly revenue from Yahoo (60 months). The latest 12 as bars with a readout, then
 * the months with their growth; the heading says which month the figures reach and when the next
 * is due, because companies publish on different days up to the 10th (data-sources §13).
 */
const props = defineProps<{
  instrumentId: InstrumentId
  /** The quote's sector: a financial company's revenue is net revenue and swings hard. */
  sector?: string | null
}>()

const query = useMonthlyRevenue(() => props.instrumentId)
const months = computed(() => query.data.value ?? [])

const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const today = computed(() => taipeiDate(now.value))
const calendars = useMarketCalendars()

const note = computed(() => {
  const latest = months.value[0]
  if (!latest) return null
  const next = nextRevenue(latest.month, today.value, calendars.value.tse)
  return {
    date: monthLabel(latest.month),
    note: next.late ? `${next.month}月營收尚未公布` : `${next.month}月營收 ${next.due} 前公布`,
    late: next.late,
  }
})

// --- Bars and readout ----------------------------------------------------------------------------
const recent = computed(() => months.value.slice(0, 12).toReversed())
const hovered = ref<number | null>(null)
const active = computed(() => hovered.value ?? recent.value.length - 1)
const shown = computed(() => recent.value[active.value] ?? null)

// --- Table ---------------------------------------------------------------------------------------
const SHORT = 12
const expanded = ref(false)
watch(
  () => props.instrumentId,
  () => {
    expanded.value = false
    hovered.value = null
  },
)
const rows = computed(() => (expanded.value ? months.value : months.value.slice(0, SHORT)))
const money = computed(() => moneyUnit(months.value.map((m) => m.revenue)))
const yearOf = (month: string) => month.slice(0, 4)
const financial = computed(() => props.sector?.includes('金融') ?? false)
/** Growth takes the up/down colours (owner 2026-12-10); 0.0% and — stay neutral. */
const tone = (ratio: number | null | undefined) => trendText(growthTrend(ratio))

const summary = computed(() => {
  const first = recent.value[0]
  const last = recent.value.at(-1)
  if (!first || !last) return ''
  const values = recent.value.map((m) => m.revenue)
  const unit = money.value
  return (
    `月營收長條圖，${monthLabel(first.month)} 到 ${monthLabel(last.month)}，` +
    `最低 ${unit.format(Math.min(...values))}、最高 ${unit.format(Math.max(...values))} ${unit.unit}`
  )
})
</script>

<template>
  <section aria-labelledby="fund-revenue">
    <PostCloseHeading id="fund-revenue" title="月營收" :note="note" />
    <template v-if="months.length > 0">
      <div class="flex h-6 items-center gap-2 px-3 text-2xs whitespace-nowrap">
        <span :class="hovered === null ? 'text-subtle-foreground' : 'text-foreground'">{{
          shown ? monthLabel(shown.month) : ''
        }}</span>
        <template v-if="shown">
          <span class="text-foreground">{{ money.format(shown.revenue) }} {{ money.unit }}</span>
          <span class="truncate text-muted-foreground"
            >月增 <span :class="tone(shown.mom)">{{ formatGrowth(shown.mom) }}</span> · 年增
            <span :class="tone(shown.yoy)">{{ formatGrowth(shown.yoy) }}</span></span
          >
        </template>
      </div>
      <div class="h-12 px-3" role="img" :aria-label="summary">
        <HistoryBars
          :values="recent.map((m) => m.revenue)"
          :trends="recent.map((m) => growthTrend(m.yoy))"
          :active="active"
          @hover="hovered = $event"
        />
      </div>

      <div :class="grid" class="mt-2 h-6 text-2xs text-subtle-foreground">
        <span>單位 {{ money.unit }}</span>
        <span class="text-right">營收</span>
        <span class="text-right">月增</span>
        <span class="text-right">年增</span>
        <span class="text-right">累計年增</span>
      </div>
      <template v-for="(row, i) in rows" :key="row.month">
        <div
          v-if="i === 0 || yearOf(row.month) !== yearOf(rows[i - 1]!.month)"
          class="flex h-6 items-end px-3 pb-0.5 text-2xs font-medium text-subtle-foreground"
        >
          {{ yearOf(row.month) }}
        </div>
        <div :class="grid" class="h-6 text-xs">
          <span class="text-muted-foreground">{{ Number(row.month.slice(5, 7)) }}月</span>
          <span class="text-right">{{ money.format(row.revenue) }}</span>
          <span class="text-right" :class="tone(row.mom)">{{ formatGrowth(row.mom) }}</span>
          <span class="text-right" :class="tone(row.yoy)">{{ formatGrowth(row.yoy) }}</span>
          <span class="text-right" :class="tone(row.ytdYoy)">{{ formatGrowth(row.ytdYoy) }}</span>
        </div>
      </template>
      <button
        v-if="months.length > SHORT"
        type="button"
        :class="CHIPS_MORE"
        @click="expanded = !expanded"
      >
        {{ expanded ? `只看近 ${SHORT} 個月` : `顯示近 ${months.length} 個月` }}
      </button>
      <p class="px-3 pt-2 pb-3 text-2xs text-subtle-foreground">
        <template v-if="financial"
          >金融業的營收是淨收益，隨投資損益大起大落，月增、年增可能是好幾倍。</template
        >長條用漲、跌的顏色標出那個月年增的正負。公司每月 10
        日前公布上個月的營收（有子公司的是合併營收），所以各檔的最新月份不同。來自 Yahoo 股市。
      </p>
    </template>
    <ChipsState
      v-else
      :pending="query.isPending.value"
      :error="query.error.value"
      error-title="無法取得月營收"
      empty="Yahoo 沒有這檔的月營收"
      :rows="5"
      @retry="query.refetch()"
    />
  </section>
</template>
