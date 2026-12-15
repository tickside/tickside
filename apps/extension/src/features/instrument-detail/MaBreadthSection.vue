<script setup lang="ts">
import { computed, ref } from 'vue'

import {
  MA_BREADTH_PERIODS,
  useHistoryHolidays,
  useMaBreadth,
  useMaBreadthHistory,
} from '@/queries/ma-breadth'

import ChipsState from './chips/ChipsState.vue'
import { CHIPS_GRID, CHIPS_MORE, CHIPS_SUBHEADING } from './chips/grid'
import { breadthRows, formatShare, historyDays, historyRows, shortDate } from './ma-breadth-view'
import { fullStamp } from './stamps'

/**
 * 漲跌家數's 站上均線家數: how many listed and OTC stocks together (about 2,000, Yahoo's screener)
 * closed above or below their 5-, 20- and 60-day averages on the previous trading day
 * (data-sources §17). Above is the market's up side, so it takes the up colour and below the down,
 * like 新高、新低 above; the share is a ratio and stays neutral. The same counts under 加權 and
 * 櫃買: the screener does not split the markets. Below them, the days this section recorded before
 * (`ma-breadth-storage.ts`), with the days it was not open shown as gaps.
 */
const query = useMaBreadth()
const history = useMaBreadthHistory()
const holidays = useHistoryHolidays()

const count = new Intl.NumberFormat('zh-TW')
/** Days of history shown before 顯示全部. */
const FIRST_DAYS = 5
const showAll = ref(false)

const breadth = computed(() => query.data.value)
const year = computed(() => (breadth.value?.date ?? '').slice(0, 4))
const rows = computed(() => (breadth.value ? breadthRows(breadth.value.lines) : []))
const date = computed(() => (breadth.value ? shortDate(breadth.value.date, year.value) : ''))
const NICKNAMES: Record<number, string> = { 5: '週線', 20: '月線', 60: '季線' }

const stamp = computed(() => {
  const b = breadth.value
  if (!b) return null
  const result = b.time === null ? '' : `；Yahoo 選股器 ${fullStamp(b.time)} 的結果`
  // core could not confirm the date (result times outside the verified hours, or no holidays):
  // say so, and the day is not recorded below.
  const inferred = b.dateConfirmed
    ? ''
    : '。日期是推定的：只有交易日 09:00–14:30 抓到的家數確定是前一個交易日的；收盤後 Yahoo 會花幾個小時換成當天的收盤，其他時候可能差一個交易日，所以不記進每日紀錄'
  return {
    label: `上市櫃合計 · ${b.dateConfirmed ? '' : '推定 '}${date.value} 收盤`,
    hint: `比的是 ${date.value}（前一個交易日）的收盤價，盤中不會變${result}${inferred}`,
  }
})

const pastDays = computed(() => historyDays(history.data.value ?? [], breadth.value?.date))
const past = computed(() =>
  breadth.value
    ? historyRows(history.data.value ?? [], {
        current: breadth.value.date,
        periods: MA_BREADTH_PERIODS,
        year: year.value,
        holidays: holidays.value,
        limit: showAll.value ? Infinity : FIRST_DAYS,
      })
    : [],
)

const footnote = computed(
  () =>
    `比的是 ${date.value} 的收盤價，盤中不會變。站上比例是站上 ÷（站上 + 跌破）；` +
    '上市、上櫃合計，加權與櫃買看到的是同一組數字。' +
    (pastDays.value === 0 ? '打開這裡的日子會記下當天的數字，之後列在上方。' : '') +
    '來自 Yahoo 選股器。',
)

const HINT =
  '前一個交易日收盤站上、跌破 5、20、60 日均線的家數（Yahoo 選股器），上市、上櫃合計約 2,000 檔。站上比例是站上 ÷（站上 + 跌破）：上市不足 N 日或剛好等於均線的不算，所以每條線的分母不同'
const HISTORY_HINT =
  '打開這個分頁的那天，會在這台電腦記下當天看到的數字（同一天只記第一次）；沒有打開的交易日沒有紀錄，以「沒有紀錄」一列標出，不補數字'
</script>

<template>
  <section aria-labelledby="detail-ma-breadth" class="mt-3 border-t">
    <h2
      id="detail-ma-breadth"
      class="flex h-8 items-center justify-between gap-2 px-3 text-2xs font-medium text-muted-foreground"
    >
      <span class="shrink-0" :title="HINT">站上均線家數</span>
      <span
        v-if="stamp"
        class="min-w-0 truncate font-normal text-subtle-foreground"
        :title="stamp.hint"
        >{{ stamp.label }}</span
      >
    </h2>
    <div v-if="breadth" class="pb-3">
      <div :class="CHIPS_GRID" class="h-6 text-2xs text-subtle-foreground">
        <span>單位 家</span>
        <span />
        <span class="text-right">站上</span>
        <span class="text-right">跌破</span>
        <span class="text-right" :title="HINT">站上比例</span>
      </div>
      <div v-for="row in rows" :key="row.period" :class="CHIPS_GRID" class="h-6 text-xs">
        <span class="text-muted-foreground" :title="`${row.label}（${NICKNAMES[row.period]}）`">{{
          row.label
        }}</span>
        <div
          class="flex h-1 gap-px overflow-hidden rounded-sm"
          :class="row.width === null && 'bg-border'"
          aria-hidden="true"
        >
          <template v-if="row.width !== null">
            <div class="bg-up" :style="{ width: row.width }" />
            <div class="flex-1 bg-down" />
          </template>
        </div>
        <span class="text-right font-medium text-up">{{ count.format(row.above) }}</span>
        <span class="text-right font-medium text-down">{{ count.format(row.below) }}</span>
        <span class="text-right">{{ formatShare(row.share) }}</span>
      </div>

      <template v-if="pastDays > 0">
        <div class="mt-2 flex h-7 items-center justify-between gap-2 pr-3">
          <h3 :class="CHIPS_SUBHEADING" class="h-auto shrink-0">每日站上比例</h3>
          <span class="min-w-0 truncate text-2xs text-subtle-foreground" :title="HISTORY_HINT"
            >有打開的日子才記錄</span
          >
        </div>
        <div :class="CHIPS_GRID" class="h-6 text-2xs text-subtle-foreground">
          <span class="col-span-2">收盤日</span>
          <span v-for="period in MA_BREADTH_PERIODS" :key="period" class="text-right"
            >{{ period }}日線</span
          >
        </div>
        <!-- The day above leads, so each line reads down its own column from it. -->
        <div :class="CHIPS_GRID" class="h-6 text-xs">
          <span class="col-span-2 font-medium">{{ date }}</span>
          <span v-for="period in MA_BREADTH_PERIODS" :key="period" class="text-right">{{
            formatShare(rows.find((row) => row.period === period)?.share ?? null)
          }}</span>
        </div>
        <template v-for="row in past" :key="row.kind === 'day' ? row.date : `gap-${row.label}`">
          <div v-if="row.kind === 'day'" :class="CHIPS_GRID" class="h-6 text-xs">
            <span class="col-span-2 text-muted-foreground">{{ row.label }}</span>
            <span v-for="(share, i) in row.shares" :key="i" class="text-right">{{
              formatShare(share)
            }}</span>
          </div>
          <p
            v-else
            class="flex h-6 items-center truncate px-3 text-2xs text-subtle-foreground"
            :title="HISTORY_HINT"
          >
            {{ row.label }}
          </p>
        </template>
        <button
          v-if="pastDays > FIRST_DAYS"
          type="button"
          :class="CHIPS_MORE"
          @click="showAll = !showAll"
        >
          {{ showAll ? `只看最近 ${FIRST_DAYS} 天` : `顯示全部 ${pastDays} 天` }}
        </button>
      </template>

      <p class="mt-2 px-3 text-2xs text-subtle-foreground">
        {{ footnote }}
      </p>
    </div>
    <ChipsState
      v-else
      :pending="query.isPending.value"
      :error="query.error.value"
      error-title="無法取得站上均線家數"
      empty="Yahoo 沒有回傳家數"
      :rows="3"
      @retry="query.refetch()"
    />
  </section>
</template>
