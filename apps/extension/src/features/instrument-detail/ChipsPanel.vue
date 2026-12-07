<script setup lang="ts">
import { computed, ref } from 'vue'

import type { GroupSummary } from '@tickside/core/compute/chips'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { useMarketCalendars } from '@/queries/calendars'
import { useStockHolders, useStockInstitutional, useStockMargin } from '@/queries/chips'
import { describeFailure } from '@/queries/errors'
import { trendClass } from '@/ui/format'
import ErrorState from '@/ui/loading/ErrorState.vue'
import Skeleton from '@/ui/loading/Skeleton.vue'

import {
  formatCount,
  formatPointChange,
  formatRatio,
  formatSignedCount,
  formatStreak,
  inWan,
  postCloseNote,
  shortDate,
} from './chips-format'
import PostCloseHeading from './PostCloseHeading.vue'

/**
 * The 籌碼 tab of a Taiwan stock or ETF: institutional trading, margin and lending balances, and
 * TDCC's weekly holder distribution. A lazy chunk; its three queries start when the tab opens and
 * each section appears as soon as its own source answers.
 */
const props = defineProps<{ instrumentId: InstrumentId }>()

const institutional = useStockInstitutional(() => props.instrumentId)
const margin = useStockMargin(() => props.instrumentId)
const holders = useStockHolders(() => props.instrumentId)
const calendars = useMarketCalendars()

const institutionalNote = computed(() => {
  const view = institutional.data.value
  return view
    ? postCloseNote('institutional', view.summary.date, new Date(), calendars.value.tse)
    : null
})
const marginNote = computed(() => {
  const view = margin.data.value
  return view ? postCloseNote('margin', view.summary.date, new Date(), calendars.value.tse) : null
})

const GROUPS = [
  { key: 'foreign', label: '外資' },
  { key: 'trust', label: '投信' },
  { key: 'dealer', label: '自營商' },
  { key: 'total', label: '合計' },
] as const

const DAILY_SHORT = 5
const showAllDays = ref(false)
const daily = computed(() => {
  const days = institutional.data.value?.days ?? []
  // Newest first; the 21st day only feeds the 20-day sums.
  const recent = days.slice(-20).toReversed()
  return showAllDays.value ? recent : recent.slice(0, DAILY_SHORT)
})
const dailyCount = computed(() => Math.min(20, institutional.data.value?.days.length ?? 0))

const marginRows = computed(() => {
  const view = margin.data.value
  if (!view) return []
  const s = view.summary
  return [
    {
      label: '融資',
      balance: s.marginBalance,
      day: view.marginChange1,
      d5: s.marginChange5,
      d20: s.marginChange20,
    },
    {
      label: '融券',
      balance: s.shortBalance,
      day: view.shortChange1,
      d5: s.shortChange5,
      d20: s.shortChange20,
    },
    {
      label: '借券賣出',
      balance: s.lendingBalance,
      day: view.lendingChange1,
      d5: s.lendingChange5,
      d20: view.lendingChange20,
    },
  ]
})

const KEYS = ['foreign', 'trust', 'dealer', 'total'] as const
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
const marginWan = computed(() => {
  const rows = marginRows.value
  return {
    balance: inWan(rows.map((r) => r.balance)),
    day: inWan(rows.map((r) => r.day)),
    d5: inWan(rows.map((r) => r.d5)),
    d20: inWan(rows.map((r) => r.d20)),
  }
})

const holdersText = (n: number) => `${formatCount(n)} 人`
const holderRows = computed(() => {
  const c = holders.data.value?.concentration
  if (!c) return []
  return [
    {
      label: '1,000 張以上',
      ratio: formatRatio(c.over1000Lots.ratio),
      holders: holdersText(c.over1000Lots.holders),
    },
    {
      label: '400 張以上',
      ratio: formatRatio(c.over400Lots.ratio),
      holders: holdersText(c.over400Lots.holders),
    },
    {
      label: '10 張以下',
      ratio: formatRatio(c.upTo10Lots.ratio),
      holders: holdersText(c.upTo10Lots.holders),
    },
  ]
})

/**
 * The figure grid: a label column and four right-aligned number columns of equal width. Number
 * columns stop growing at 6rem, so a wide side panel keeps the figures together on the right.
 */
const grid =
  'grid grid-cols-[minmax(3rem,1fr)_repeat(4,minmax(0,6rem))] items-center gap-x-2 px-3 whitespace-nowrap'
</script>

<template>
  <div class="@container pb-3">
    <section aria-labelledby="chips-institutional">
      <PostCloseHeading id="chips-institutional" title="三大法人" :note="institutionalNote" />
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
            {{
              formatSignedCount(institutional.data.value.summary[group.key].net5, summaryWan.net5)
            }}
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
          <span class="col-span-3 pl-2 text-2xs text-subtle-foreground">
            較前日 {{ formatPointChange(institutional.data.value.foreignHoldingChange) }} 百分點
          </span>
        </div>

        <h3 class="mt-1 flex h-7 items-center px-3 text-2xs font-medium text-muted-foreground">
          每日買賣超
        </h3>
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
          class="h-7 w-full text-2xs text-subtle-foreground transition-colors hover:bg-accent hover:text-foreground"
          @click="showAllDays = !showAllDays"
        >
          {{ showAllDays ? `只看近 ${DAILY_SHORT} 日` : `顯示近 ${dailyCount} 日` }}
        </button>
      </template>
      <div
        v-else-if="institutional.isPending.value"
        class="space-y-2.5 px-3 py-1"
        aria-label="載入中"
      >
        <div v-for="n in 5" :key="n" class="flex justify-between gap-3">
          <Skeleton class="h-3 w-10" />
          <Skeleton class="h-3 w-40" />
        </div>
      </div>
      <ErrorState
        v-else-if="institutional.isError.value"
        title="無法取得法人資料"
        :detail="describeFailure(institutional.error.value)"
        @retry="institutional.refetch()"
      />
      <p v-else class="px-3 pb-3 text-xs text-muted-foreground">沒有法人買賣資料</p>
    </section>

    <section aria-labelledby="chips-margin" class="mt-3 border-t">
      <PostCloseHeading id="chips-margin" title="融資融券" :note="marginNote" />
      <template v-if="margin.data.value">
        <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
          <span>單位 張</span>
          <span class="text-right">餘額</span>
          <span class="text-right">當日增減</span>
          <span class="text-right">5 日</span>
          <span class="text-right">20 日</span>
        </div>
        <div v-for="row in marginRows" :key="row.label" :class="grid" class="h-6 text-xs">
          <span class="text-muted-foreground">{{ row.label }}</span>
          <span class="text-right">{{ formatCount(row.balance, marginWan.balance) }}</span>
          <span class="text-right">{{ formatSignedCount(row.day, marginWan.day) }}</span>
          <span class="text-right">{{ formatSignedCount(row.d5, marginWan.d5) }}</span>
          <span class="text-right">{{ formatSignedCount(row.d20, marginWan.d20) }}</span>
        </div>
        <!-- Ratios of the balances, under the 餘額 column. -->
        <div :class="grid" class="h-6 border-t text-xs">
          <span class="text-muted-foreground">券資比</span>
          <span class="text-right">{{ formatRatio(margin.data.value.summary.shortToMargin) }}</span>
        </div>
        <div :class="grid" class="h-6 text-xs">
          <span class="text-muted-foreground">融資使用率</span>
          <span class="text-right">{{ formatRatio(margin.data.value.summary.marginUsage) }}</span>
        </div>
      </template>
      <div v-else-if="margin.isPending.value" class="space-y-2.5 px-3 py-1" aria-label="載入中">
        <div v-for="n in 4" :key="n" class="flex justify-between gap-3">
          <Skeleton class="h-3 w-10" />
          <Skeleton class="h-3 w-40" />
        </div>
      </div>
      <ErrorState
        v-else-if="margin.isError.value"
        title="無法取得資券資料"
        :detail="describeFailure(margin.error.value)"
        @retry="margin.refetch()"
      />
      <p v-else class="px-3 pb-3 text-xs text-muted-foreground">這檔沒有信用交易資料</p>
    </section>

    <section aria-labelledby="chips-holders" class="mt-3 border-t">
      <PostCloseHeading
        id="chips-holders"
        title="集保股權分散"
        :note="
          holders.data.value
            ? { date: shortDate(holders.data.value.distribution.date), note: null, late: false }
            : null
        "
        cadence="每週更新"
      />
      <template v-if="holders.data.value">
        <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
          <span class="col-span-3">持股</span>
          <span class="text-right">占集保</span>
          <span class="text-right">人數</span>
        </div>
        <div v-for="row in holderRows" :key="row.label" :class="grid" class="h-6 text-xs">
          <span class="col-span-3 text-muted-foreground">{{ row.label }}</span>
          <span class="text-right">{{ row.ratio }}</span>
          <span class="text-right">{{ row.holders }}</span>
        </div>
        <div :class="grid" class="h-6 border-t text-xs">
          <span class="col-span-4 text-muted-foreground">股東人數</span>
          <span class="text-right">
            {{ formatCount(holders.data.value.concentration.totalHolders) }} 人
          </span>
        </div>
      </template>
      <div v-else-if="holders.isPending.value" class="space-y-2.5 px-3 py-1" aria-label="載入中">
        <div v-for="n in 4" :key="n" class="flex justify-between gap-3">
          <Skeleton class="h-3 w-14" />
          <Skeleton class="h-3 w-32" />
        </div>
      </div>
      <ErrorState
        v-else-if="holders.isError.value"
        title="無法取得集保資料"
        :detail="describeFailure(holders.error.value)"
        @retry="holders.refetch()"
      />
      <p v-else class="px-3 pb-3 text-xs text-muted-foreground">集保沒有這檔的股權分散資料</p>
    </section>
  </div>
</template>
