<script setup lang="ts">
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, ref } from 'vue'

import { taipeiDate } from '@tickside/core/domain/market'
import { usePutCallHistory } from '@/queries/market-chips'
import LineSparkline from '@/ui/sparkline/LineSparkline.vue'

import { PUT_CALL_HELP } from '../chart-help'
import ChipsState from './ChipsState.vue'
import { formatCount, formatRatio, formatRemaining, shortDate, slashDate } from './chips-format'
import { CHIPS_GRID as grid, CHIPS_SUBHEADING } from './grid'
import HistoryFooter from './HistoryFooter.vue'
import PostCloseHeading from './PostCloseHeading.vue'

/**
 * TAIFEX's whole-market TXO put/call ratios: the latest day beside the one before, the open
 * interest ratio's trend over everything loaded, and the daily figures. One to three months at
 * first (`putCallPages`); two more months per request, back to TXO's first day.
 */
/** Older pages asked for beyond the first view. */
const more = ref(0)
const { history, refetchFailed } = usePutCallHistory(more)
const view = computed(() => history.value.view)

const ROWS = [
  { label: '未平倉', key: 'openInterestRatio' },
  { label: '成交量', key: 'volumeRatio' },
] as const

const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const currentYear = computed(() => taipeiDate(now.value).slice(0, 4))
/** `12/4`, or `2025/12/4` outside this year. */
const dated = (iso: string) =>
  iso.slice(0, 4) === currentYear.value ? shortDate(iso) : slashDate(iso)

const series = computed(() => history.value.days.map((d) => d.openInterestRatio))
const hovered = ref<number | null>(null)
const hoveredDay = computed(() =>
  hovered.value === null ? null : (history.value.days[hovered.value] ?? null),
)
const range = computed(() => {
  const days = history.value.days
  const first = days[0]
  const last = days.at(-1)
  return first && last ? `${dated(first.date)}–${dated(last.date)}，${days.length} 日` : ''
})
const extremes = computed(() => {
  const values = series.value
  return values.length > 0
    ? `最低 ${formatRatio(Math.min(...values))}，最高 ${formatRatio(Math.max(...values))}`
    : ''
})

const SHORT = 5
const expanded = ref(false)
const daily = computed(() => {
  const newestFirst = history.value.days.toReversed()
  return expanded.value ? newestFirst : newestFirst.slice(0, SHORT)
})
const yearOf = (iso: string) => iso.slice(0, 4)

/**
 * What is loading and how long it takes (vision.md: say the limits people feel, not the
 * mechanism): TAIFEX takes two queries every three seconds, one per 60-day segment, shared with
 * the open-interest report on this sub-tab.
 */
const loading = computed(
  () => `載入中，${formatRemaining(history.value.remaining * 1.5)}（受期交所查詢頻率限制）`,
)

const footer = computed(() => {
  const h = history.value
  const count = h.days.length
  const toggle = expanded.value
    ? `只看近 ${SHORT} 日`
    : count > SHORT
      ? `顯示已載入的 ${count} 日`
      : null
  if (h.remaining > 0)
    return { toggle, state: 'loading' as const, status: loading.value, label: '' }
  if (h.atStart) {
    return {
      toggle,
      state: 'start' as const,
      status: `已到期交所資料的起點（${slashDate(h.start)}）`,
      label: '',
    }
  }
  return {
    toggle,
    state: 'load' as const,
    status: '',
    label: h.error ? '無法取得更早的資料 · 重試' : '載入更早兩個月',
  }
})
const loadMore = () => {
  expanded.value = true
  if (history.value.error) refetchFailed()
  else more.value += 1
}
</script>

<template>
  <section aria-labelledby="market-putcall">
    <PostCloseHeading
      id="market-putcall"
      title="選擇權 Put/Call 比"
      :help="PUT_CALL_HELP"
      :note="view ? { date: shortDate(view.latest.date), note: null, late: false } : null"
    />
    <template v-if="view">
      <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
        <span class="col-span-3" />
        <span class="text-right">{{ shortDate(view.latest.date) }}</span>
        <span class="text-right">{{
          view.previous ? shortDate(view.previous.date) : '前一日'
        }}</span>
      </div>
      <div v-for="row in ROWS" :key="row.key" :class="grid" class="h-6 text-xs">
        <span class="col-span-3 text-muted-foreground">{{ row.label }}</span>
        <span class="text-right">{{ formatRatio(view.latest[row.key]) }}</span>
        <span class="text-right text-muted-foreground">{{
          formatRatio(view.previous?.[row.key])
        }}</span>
      </div>

      <template v-if="series.length > 1">
        <div class="mt-1 flex h-7 items-center justify-between gap-2 pr-3">
          <h3 :class="CHIPS_SUBHEADING" class="h-auto shrink-0">未平倉比走勢</h3>
          <span v-if="hoveredDay" class="truncate text-2xs text-foreground">
            {{ dated(hoveredDay.date) }} · {{ formatRatio(hoveredDay.openInterestRatio) }}
          </span>
          <span v-else class="truncate text-2xs text-subtle-foreground">{{ range }}</span>
        </div>
        <div
          class="h-10 px-3"
          role="img"
          :aria-label="`未平倉 Put/Call 比走勢，${range}，${extremes}，虛線是 100%`"
        >
          <LineSparkline
            :values="series"
            :reference="1"
            :highlight="hovered"
            @hover="hovered = $event"
          />
        </div>
      </template>

      <h3 :class="CHIPS_SUBHEADING" class="mt-2">每日</h3>
      <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
        <span>單位 口</span>
        <span class="text-right">賣權</span>
        <span class="text-right">買權</span>
        <span class="text-right">未平倉比</span>
        <span class="text-right">成交量比</span>
      </div>
      <template v-for="(day, i) in daily" :key="day.date">
        <div
          v-if="i > 0 && yearOf(day.date) !== yearOf(daily[i - 1]!.date)"
          class="flex h-6 items-end px-3 pb-0.5 text-2xs font-medium text-subtle-foreground"
        >
          {{ yearOf(day.date) }}
        </div>
        <div :class="grid" class="h-6 text-xs">
          <span class="text-muted-foreground">{{ dated(day.date) }}</span>
          <span class="text-right">{{ formatCount(day.putOpenInterest) }}</span>
          <span class="text-right">{{ formatCount(day.callOpenInterest) }}</span>
          <span class="text-right">{{ formatRatio(day.openInterestRatio) }}</span>
          <span class="text-right text-muted-foreground">{{ formatRatio(day.volumeRatio) }}</span>
        </div>
      </template>
      <HistoryFooter
        :toggle="footer.toggle"
        :state="footer.state"
        :status="footer.status"
        :load-label="footer.label"
        @toggle="expanded = !expanded"
        @load="loadMore"
      />
      <p class="px-3 pt-2 text-2xs text-subtle-foreground">
        Put/Call 比是賣權除以買權；賣權、買權是全市場未平倉口數，走勢的虛線是 100%。
      </p>
    </template>
    <template v-else>
      <ChipsState
        :pending="history.remaining > 0 && !history.error"
        :error="history.error"
        error-title="無法取得 Put/Call 比"
        empty="期交所沒有 Put/Call 比資料"
        :rows="2"
        @retry="refetchFailed()"
      />
      <p
        v-if="history.remaining > 0 && !history.error"
        class="px-3 pt-2 text-2xs text-subtle-foreground"
        aria-live="polite"
      >
        {{ loading }}
      </p>
    </template>
  </section>
</template>
