<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { GroupSummary } from '@tickside/core/compute/chips'
import { CHIP_DAYS } from '@tickside/core/compute/stock-features/history'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { useMarketCalendars } from '@/queries/calendars'
import { useOlderInstitutionalDays, useStockInstitutional } from '@/queries/chips'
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
const props = defineProps<{ instrumentId: InstrumentId }>()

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

/**
 * Days listed at first, then a month, then the three months the sums are read from. Older ones,
 * as far as the source goes, are fetched when asked for.
 */
const DAILY_SHORT = 5
const DAILY_MONTH = 20
const shownDays = ref(DAILY_SHORT)
watch(
  () => props.instrumentId,
  () => {
    shownDays.value = DAILY_SHORT
    wantsOlder.value = false
  },
)
const wantsOlder = ref(false)
const older = useOlderInstitutionalDays(() => props.instrumentId, wantsOlder)
/** Newest first. */
const allDays = computed(() => {
  const days = institutional.data.value?.days ?? []
  const first = days[0]?.date
  const before = first ? (older.data.value ?? []).filter((day) => day.date < first) : []
  return [...before, ...days].toReversed()
})
const loadOlder = async () => {
  if (wantsOlder.value) await older.refetch()
  wantsOlder.value = true
}
watch(
  () => older.data.value,
  (days) => {
    // Not when they were only there from an earlier look at this stock.
    if (days && wantsOlder.value) shownDays.value = Infinity
  },
)
/** All there are to show, and maybe more to fetch: a new listing has no days before its first. */
const canLoadOlder = computed(
  () => !moreDays.value && !older.data.value && allDays.value.length >= CHIP_DAYS,
)
const atStart = computed(() => older.data.value !== undefined && !moreDays.value)
const daily = computed(() => allDays.value.slice(0, shownDays.value))
/** How many the next step lists; `null` once all are. */
const moreDays = computed(() => {
  const count = allDays.value.length
  if (shownDays.value >= count) return null
  return shownDays.value < DAILY_MONTH ? Math.min(DAILY_MONTH, count) : count
})

/** Per column: whether it is shown in 萬 (see `inWan`). */
const summaryWan = computed(() => {
  const s = institutional.data.value?.summary
  const column = (pick: (g: GroupSummary) => number | null) =>
    inWan(s ? KEYS.map((k) => pick(s[k])) : [])
  return { net: column((g) => g.net), net5: column((g) => g.net5), net20: column((g) => g.net20) }
})
// Over all of them, so expanding the list does not change a column's unit; older days may.
const dailyWan = computed(() => {
  const days = allDays.value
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
      <div class="flex">
        <button
          v-if="shownDays > DAILY_SHORT"
          type="button"
          :class="CHIPS_MORE"
          @click="shownDays = DAILY_SHORT"
        >
          只看近 {{ DAILY_SHORT }} 日
        </button>
        <button v-if="moreDays" type="button" :class="CHIPS_MORE" @click="shownDays = moreDays">
          顯示近 {{ moreDays }} 日
        </button>
        <button
          v-else-if="canLoadOlder"
          type="button"
          :class="CHIPS_MORE"
          :disabled="older.isFetching.value"
          @click="loadOlder"
        >
          {{
            older.isFetching.value
              ? '載入中…'
              : older.isError.value
                ? '無法取得更早的資料 · 重試'
                : '載入更早'
          }}
        </button>
        <p
          v-else-if="atStart"
          class="flex h-7 w-full items-center justify-center text-2xs text-subtle-foreground"
        >
          已到 Yahoo 資料的起點
        </p>
      </div>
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
