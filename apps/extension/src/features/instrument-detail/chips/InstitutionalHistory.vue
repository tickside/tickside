<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'
import { useQueryClient } from '@tanstack/vue-query'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, reactive, ref, watch } from 'vue'

import { taipeiDate } from '@tickside/core/domain/market'
import { useMarketCalendars } from '@/queries/calendars'
import {
  HISTORY_PAGE,
  REQUESTS_PER_10S,
  reportDetail,
  reportKey,
  useInstitutionalHistory,
  type HistoryRow,
  type ReportPeriod,
} from '@/queries/institutional-history'
import type { ListingMarket } from '@/queries/market-chips'
import { useUi } from '@/stores/ui'
import { cn } from '@/ui/cn'
import { trendClass } from '@/ui/format'
import Skeleton from '@/ui/loading/Skeleton.vue'

import { formatRemaining, formatSignedYi, formatYi, shortDate, slashDate } from './chips-format'
import { CHIPS_GRID as grid, CHIPS_SEGMENT, CHIPS_SUBHEADING } from './grid'
import HistoryFooter from './HistoryFooter.vue'

/**
 * The exchange's institutional net buying by day, week or month, newest first, a page at a time
 * back to its first report. Rows appear as each rate-limited request returns; a row opens the
 * period's full report (buying, selling, and the finer rows older reports lack).
 */
const props = defineProps<{
  market: ListingMarket
  /** The latest published trading day; days are listed from here. `null` until it is known. */
  latestDay: string | null
  source: string
}>()

const PERIODS = [
  { id: 'd', label: '日', header: '日期', unit: '日' },
  { id: 'w', label: '週', header: '週', unit: '週' },
  { id: 'm', label: '月', header: '月', unit: '個月' },
] as const

const ui = useUi()
const period = computed<ReportPeriod>({
  get: () => PERIODS.find((p) => p.id === ui.state.value.institutionalPeriod)?.id ?? 'd',
  set: (id) => ui.set('institutionalPeriod', id),
})
const meta = computed(() => PERIODS.find((p) => p.id === period.value)!)

// Pages loaded per period, kept while the section is open so switching back keeps the depth.
const counts = reactive<Record<ReportPeriod, number>>({ ...HISTORY_PAGE })
// Follows the date while a side panel stays open past midnight (本週, what is final).
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const today = computed(() => taipeiDate(now.value))
const calendars = useMarketCalendars()

const history = useInstitutionalHistory({
  market: () => props.market,
  period,
  count: () => counts[period.value],
  latest: () => (period.value === 'd' ? props.latestDay : today.value),
  today,
  holidays: () => calendars.value.tse,
})

// Progress counts the rows asked for by the last 「載入更早」 (all rows right after opening or
// switching period), so a cached period shows 0／10 for its next page, not 10／20.
const batchStart = ref(0)
watch(period, () => (batchStart.value = 0))
const progress = computed(() => {
  const rows = history.value.rows.slice(batchStart.value)
  return { done: rows.filter((r) => r.state !== 'pending').length, total: rows.length }
})

const footer = computed(() => {
  const h = history.value
  if (h.pending > 0) {
    const { done, total } = progress.value
    return {
      state: 'loading' as const,
      status:
        `載入中 ${done}／${total}，${formatRemaining(((total - done) / REQUESTS_PER_10S) * 10)}` +
        `（受${props.source}查詢頻率限制）` +
        (period.value === 'd' ? '；看長期改用週、月較快' : ''),
    }
  }
  if (h.atStart) {
    return {
      state: 'start' as const,
      status: startNotice(h.start),
    }
  }
  return { state: 'load' as const, status: '' }
})
/** At the source's start; the first, partial week or month is not listed (core leaves it out). */
const startNotice = (start: string) => {
  const day = slashDate(start)
  if (period.value === 'd') return `已到${props.source}資料的起點（${day}）`
  const first = period.value === 'w' ? '第一週' : '第一個月'
  return `已到${props.source}資料的起點（${day}）；${first}不完整，所以不列`
}
const loadMore = () => {
  batchStart.value = history.value.rows.length
  counts[period.value] += HISTORY_PAGE[period.value]
}

const open = ref<string | null>(null)
watch(period, () => (open.value = null))
const toggle = (row: HistoryRow) => {
  if (row.state === 'ready') open.value = open.value === row.anchor ? null : row.anchor
}

const client = useQueryClient()
const retry = (row: HistoryRow) =>
  void client.refetchQueries({ queryKey: reportKey(props.market, period.value, row.anchor) })

/**
 * The label, and a tail shown from 32rem (below it the label column is 48 px until the figures
 * reach full width; screen readers always get it): a week's Monday, then `–12/4`; the current
 * week or month, then how far the exchange's sum reaches (`本月`, ` 至 12/4`), since TWSE posts
 * week and month sums later than the daily report.
 */
const labelParts = (row: HistoryRow): [string, string | null] => {
  if (row.current && row.coverageTo) return [row.label, ` 至 ${shortDate(row.coverageTo)}`]
  const dash = row.label.indexOf('–')
  return dash < 0 ? [row.label, null] : [row.label.slice(0, dash), row.label.slice(dash)]
}

/** The current week's or month's sum, when it does not reach the latest trading day. */
const currentCoverage = computed(() => {
  const row = history.value.rows.find((r) => r.current && r.coverageTo)
  return row?.coverageTo ? `本${meta.value.label}目前公布到 ${shortDate(row.coverageTo)}` : null
})
const footnote = computed(() =>
  period.value === 'd'
    ? '查過的日子存在這台電腦，下次直接顯示。'
    : `週、月是交易所公布的合計，比日報晚更新${currentCoverage.value ? `：${currentCoverage.value}` : ''}。查過的期間存在這台電腦，下次直接顯示。`,
)

/** Why a row has no figures: not out yet (the current period), or nothing to report. */
const emptyText = (row: HistoryRow) => {
  if (row.current) return period.value === 'd' ? '尚未公布' : `還沒有${meta.value.label}合計`
  return period.value === 'd'
    ? '休市，沒有資料'
    : `交易所沒有這${meta.value.label === '週' ? '週' : '個月'}的合計`
}

const NETS = ['foreign', 'trust', 'dealer', 'total'] as const

const detailOf = (row: HistoryRow) => {
  const detail = reportDetail(row.report!)
  return {
    ...detail,
    span: detail.span && `${shortDate(detail.span.from)}–${shortDate(detail.span.to)}`,
  }
}
</script>

<template>
  <div class="@container">
    <div class="mt-1 flex h-8 items-center justify-between gap-2 pr-3">
      <h3 :class="CHIPS_SUBHEADING" class="h-auto">買賣超歷史</h3>
      <div class="flex items-center gap-0.5" role="group" aria-label="期間">
        <button
          v-for="p in PERIODS"
          :key="p.id"
          type="button"
          :class="CHIPS_SEGMENT"
          :aria-pressed="period === p.id"
          @click="period = p.id"
        >
          {{ p.label }}
        </button>
      </div>
    </div>
    <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
      <span>{{ meta.header }}</span>
      <span class="text-right">外資</span>
      <span class="text-right">投信</span>
      <span class="text-right">自營商</span>
      <span class="text-right">合計</span>
    </div>
    <template v-for="row in history.rows" :key="row.anchor">
      <div
        v-if="row.yearBreak"
        class="flex h-6 items-end px-3 pb-0.5 text-2xs font-medium text-subtle-foreground"
      >
        {{ row.yearBreak }}
      </div>
      <button
        v-if="row.state === 'ready'"
        type="button"
        :class="
          cn(
            grid,
            'h-6 w-full text-left text-xs transition-colors hover:bg-accent',
            open === row.anchor && 'bg-accent',
          )
        "
        :aria-expanded="open === row.anchor"
        @click="toggle(row)"
      >
        <span class="flex min-w-0 items-center gap-0.5 text-muted-foreground">
          <ChevronRight
            class="-ml-1 size-3 shrink-0 text-subtle-foreground transition-transform motion-reduce:transition-none"
            :class="open === row.anchor && 'rotate-90'"
            aria-hidden="true"
          />
          <span class="truncate">
            {{ labelParts(row)[0]
            }}<span v-if="labelParts(row)[1]" class="sr-only @[32rem]:not-sr-only">{{
              labelParts(row)[1]
            }}</span>
          </span>
        </span>
        <span
          v-for="key in NETS"
          :key="key"
          class="text-right"
          :class="trendClass(row.report![key].net)"
        >
          {{ formatSignedYi(row.report![key].net) }}
        </span>
      </button>
      <div v-else :class="grid" class="h-6 text-xs">
        <span class="truncate pl-2.5 text-muted-foreground">
          {{ labelParts(row)[0]
          }}<span v-if="labelParts(row)[1]" class="sr-only @[32rem]:not-sr-only">{{
            labelParts(row)[1]
          }}</span>
        </span>
        <template v-if="row.state === 'pending'">
          <Skeleton v-for="key in NETS" :key="key" class="ml-auto h-3 w-9" />
        </template>
        <span
          v-else-if="row.state === 'empty'"
          class="col-span-4 text-right text-2xs text-subtle-foreground"
        >
          {{ emptyText(row) }}
        </span>
        <button
          v-else
          type="button"
          class="col-span-4 justify-self-end text-2xs text-subtle-foreground transition-colors hover:text-foreground"
          @click="retry(row)"
        >
          無法取得 · 重試
        </button>
      </div>
      <div v-if="open === row.anchor && row.report" class="pb-1">
        <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
          <span class="col-span-2 pl-2.5">{{ detailOf(row).span ?? '單位 億元' }}</span>
          <span class="text-right">買進</span>
          <span class="text-right">賣出</span>
          <span class="text-right">買賣超</span>
        </div>
        <div
          v-for="d in detailOf(row).rows"
          :key="d.key"
          :class="[grid, d.key === 'total' && 'border-t']"
          class="h-6 text-xs"
        >
          <span
            class="col-span-2 text-muted-foreground"
            :class="[
              d.indent ? 'pl-5' : 'pl-2.5',
              d.key === 'total' && 'font-medium text-foreground',
            ]"
            >{{ d.label }}</span
          >
          <span class="text-right" :class="!d.flow && 'text-subtle-foreground'">{{
            formatYi(d.flow?.buy)
          }}</span>
          <span class="text-right" :class="!d.flow && 'text-subtle-foreground'">{{
            formatYi(d.flow?.sell)
          }}</span>
          <span
            class="text-right"
            :class="d.flow ? trendClass(d.flow.net) : 'text-subtle-foreground'"
          >
            {{ formatSignedYi(d.flow?.net) }}
          </span>
        </div>
        <p
          v-if="detailOf(row).missing.length > 0"
          class="px-3 pt-1 pl-5.5 text-2xs text-subtle-foreground"
        >
          這份報表沒有分列{{ detailOf(row).missing.join('、') }}，所以是「—」。
        </p>
      </div>
    </template>
    <HistoryFooter
      v-if="history.rows.length > 0"
      :state="footer.state"
      :status="footer.status"
      :load-label="`載入更早 ${HISTORY_PAGE[period]} ${meta.unit}`"
      @load="loadMore"
    />
    <p class="px-3 pt-2 text-2xs text-subtle-foreground">{{ footnote }}</p>
  </div>
</template>
