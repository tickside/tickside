<script setup lang="ts">
import { computed, ref } from 'vue'

import type { GroupSummary } from '@tickside/core/compute/chips'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { useMarketCalendars } from '@/queries/calendars'
import { useStockInstitutional } from '@/queries/chips'
import { trendClass } from '@/ui/format'

import ChipsState from './ChipsState.vue'
import {
  formatPointChange,
  formatRatio,
  formatSignedCount,
  formatStreak,
  inWan,
  postCloseNote,
  shortDate,
} from './chips-format'
import { CHIPS_GRID as grid, CHIPS_MORE, CHIPS_SUBHEADING } from './grid'
import PostCloseHeading from './PostCloseHeading.vue'

/** A stock's 三大法人: today's net, streaks, 5- and 20-day sums, foreign holding, daily list. */
/** `compact`: a half zone of the detail page, the first table only (ADR 0017). */
const props = defineProps<{ instrumentId: InstrumentId; compact?: boolean }>()

const institutional = useStockInstitutional(() => props.instrumentId)
const calendars = useMarketCalendars()

const note = computed(() => {
  const view = institutional.data.value
  return view
    ? postCloseNote('institutional', view.summary.date, new Date(), calendars.value.tse)
    : null
})

/**
 * The holding's date when it is older than the trading figures (Yahoo fills it in later the same
 * evening), so the row never passes yesterday's holding off as today's.
 */
const holdingLagDate = computed(() => {
  const view = institutional.data.value
  return view?.foreignHoldingDate && view.foreignHoldingDate !== view.summary.date
    ? `${shortDate(view.foreignHoldingDate)} 資料`
    : null
})

const GROUPS = [
  { key: 'foreign', label: '外資' },
  { key: 'trust', label: '投信' },
  { key: 'dealer', label: '自營商' },
  { key: 'total', label: '合計' },
] as const
const KEYS = ['foreign', 'trust', 'dealer', 'total'] as const

const DAILY_SHORT = 5
const showAllDays = ref(false)
const daily = computed(() => {
  const days = institutional.data.value?.days ?? []
  // Newest first; the 21st day only feeds the 20-day sums.
  const recent = days.slice(-20).toReversed()
  return showAllDays.value ? recent : recent.slice(0, DAILY_SHORT)
})
const dailyCount = computed(() => Math.min(20, institutional.data.value?.days.length ?? 0))

/** Per column: whether it is shown in 萬 (see `inWan`). */
const summaryWan = computed(() => {
  const s = institutional.data.value?.summary
  const column = (pick: (g: GroupSummary) => number | null) =>
    inWan(s ? KEYS.map((k) => pick(s[k])) : [])
  return { net: column((g) => g.net), net5: column((g) => g.net5), net20: column((g) => g.net20) }
})
// Over all 20 days, so expanding the list never changes a column's unit.
const dailyWan = computed(() => {
  const days = institutional.data.value?.days.slice(-20) ?? []
  return Object.fromEntries(KEYS.map((k) => [k, inWan(days.map((d) => d[k].net))])) as Record<
    (typeof KEYS)[number],
    boolean
  >
})
</script>

<template>
  <section aria-labelledby="chips-institutional">
    <PostCloseHeading id="chips-institutional" title="三大法人" :note="note" />
    <template v-if="institutional.data.value">
      <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
        <span>單位 張</span>
        <span class="text-right">買賣超</span>
        <span class="text-right">連續</span>
        <span class="text-right">5 日</span>
        <span class="text-right">20 日</span>
      </div>
      <div
        v-for="group in GROUPS"
        :key="group.key"
        :class="[grid, group.key === 'total' && 'border-t']"
        class="h-6 text-xs"
      >
        <!-- 合計 stands out by its rule and label; bold figures would not fit 320 px. -->
        <span
          class="text-muted-foreground"
          :class="group.key === 'total' && 'font-medium text-foreground'"
          >{{ group.label }}</span
        >
        <span
          class="text-right"
          :class="trendClass(institutional.data.value.summary[group.key].net)"
        >
          {{ formatSignedCount(institutional.data.value.summary[group.key].net, summaryWan.net) }}
        </span>
        <span class="text-right text-muted-foreground">
          {{ formatStreak(institutional.data.value.summary[group.key].streak) }}
        </span>
        <span
          class="text-right"
          :class="trendClass(institutional.data.value.summary[group.key].net5)"
        >
          {{ formatSignedCount(institutional.data.value.summary[group.key].net5, summaryWan.net5) }}
        </span>
        <span
          class="text-right"
          :class="trendClass(institutional.data.value.summary[group.key].net20)"
        >
          {{
            formatSignedCount(institutional.data.value.summary[group.key].net20, summaryWan.net20)
          }}
        </span>
      </div>
      <template v-if="!compact">
        <div
          v-if="institutional.data.value.foreignHolding !== null"
          :class="grid"
          class="h-7 text-xs"
        >
          <span class="text-muted-foreground">外資持股</span>
          <span class="text-right">{{ formatRatio(institutional.data.value.foreignHolding) }}</span>
          <span class="col-span-3 truncate pl-2 text-2xs text-subtle-foreground">
            <template v-if="holdingLagDate">{{ holdingLagDate }} · </template>較前日
            {{ formatPointChange(institutional.data.value.foreignHoldingChange) }} 百分點
          </span>
        </div>

        <h3 :class="CHIPS_SUBHEADING" class="mt-1">每日買賣超</h3>
        <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
          <span>日期</span>
          <span class="text-right">外資</span>
          <span class="text-right">投信</span>
          <span class="text-right">自營商</span>
          <span class="text-right">合計</span>
        </div>
        <div v-for="day in daily" :key="day.date" :class="grid" class="h-6 text-xs">
          <span class="text-muted-foreground">{{ shortDate(day.date) }}</span>
          <span v-for="key in KEYS" :key="key" class="text-right" :class="trendClass(day[key].net)">
            {{ formatSignedCount(day[key].net, dailyWan[key]) }}
          </span>
        </div>
        <button
          v-if="dailyCount > DAILY_SHORT"
          type="button"
          :class="CHIPS_MORE"
          @click="showAllDays = !showAllDays"
        >
          {{ showAllDays ? `只看近 ${DAILY_SHORT} 日` : `顯示近 ${dailyCount} 日` }}
        </button>
      </template>
    </template>
    <ChipsState
      v-else
      :pending="institutional.isPending.value"
      :error="institutional.error.value"
      error-title="無法取得法人資料"
      empty="沒有法人買賣資料"
      :rows="5"
      @retry="institutional.refetch()"
    />
  </section>
</template>
