<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'
import { refDebounced, useIntervalFn, useNow, useOnline } from '@vueuse/core'
import { computed, ref } from 'vue'

import { breadthReading } from '@tickside/core/compute/readings'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import { useMarketCalendars } from '@/queries/calendars'
import { useDailyCloses } from '@/queries/candles'
import { describeFailure } from '@/queries/errors'
import {
  BREADTH_PAGE,
  BREADTH_PERIODS,
  marketDaysStart,
  useMarketBreadth,
  type ListingVenue,
} from '@/queries/market-breadth'
import { useUi } from '@/stores/ui'
import { trendClass } from '@/ui/format'
import Skeleton from '@/ui/loading/Skeleton.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import { MA_BREADTH_HELP } from './chart-help'
import {
  datedIn,
  formatCount,
  formatSignedCount,
  postCloseNote,
  shortDate,
} from './chips/chips-format'
import ChipsState from './chips/ChipsState.vue'
import { CHIPS_GRID, CHIPS_MORE } from './chips/grid'
import HistoryFooter from './chips/HistoryFooter.vue'
import PostCloseHeading from './chips/PostCloseHeading.vue'
import { aboveShare, breadthRows, fillFooter, formatShare, netMoves } from './ma-breadth-view'
import MaBreadthChart from './MaBreadthChart.vue'
import { breadthLine } from './state-lines'
import StateLine from './StateLine.vue'

/**
 * 漲跌家數's 站上均線家數: how many of one exchange's common stocks closed above or below their 5-,
 * 20- and 60-day averages, and how that share moved over the days loaded. Mounting this starts
 * downloading the whole market's closes (ADR 0025), so `LowerZone` waits until it is scrolled to. Above is the market's up side, so it takes the up colour and
 * below the down; a share is a ratio and stays neutral.
 */
const props = defineProps<{
  indexId: InstrumentId
  venue: ListingVenue
  /** Expanded, the chart is taller; the content is the same. */
  expanded: boolean
}>()

const EXCHANGES = {
  tse: { index: '加權', market: '上市', stocks: '上市普通股', source: '證交所' },
  otc: { index: '櫃買', market: '上櫃', stocks: '上櫃普通股', source: '櫃買中心' },
} as const
const exchange = computed(() => EXCHANGES[props.venue])

const ui = useUi()
const count = computed(() => Math.max(BREADTH_PAGE, ui.state.value.breadthDays?.[props.venue] ?? 0))
const loadMore = () =>
  ui.set('breadthDays', {
    ...ui.state.value.breadthDays,
    [props.venue]: count.value + BREADTH_PAGE,
  })

const { days, pending, filling, progress, seeding, awaiting, atStart, error, retry } =
  useMarketBreadth(() => props.venue, count)
const latest = computed(() => days.value.at(-1))
const closes = useDailyCloses(
  () => props.indexId,
  () => latest.value?.date ?? null,
)
const stateLine = computed(() => {
  const reading = breadthReading(
    days.value,
    days.value.map((day) => closes.value.get(day.date) ?? null),
  )
  return reading && breadthLine(reading, exchange.value.index)
})
const rows = computed(() => breadthRows(latest.value, BREADTH_PERIODS, days.value.length))

const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const year = computed(() => taipeiDate(now.value).slice(0, 4))
const calendars = useMarketCalendars()
const note = computed(() => {
  const date = latest.value?.date
  if (!date) return null
  if (awaiting.value) {
    return { date: shortDate(date), note: `${shortDate(awaiting.value)} 尚未公布`, late: true }
  }
  const status = postCloseNote('marketDays', date, now.value, calendars.value.tse)
  // Behind but not awaiting: the day is on its way, and the row under the chart says so.
  return status.late ? { ...status, note: null, late: false } : status
})

// Our own loading reports within seconds; still nothing after that is another page's turn,
// or an exchange that is slow to answer.
const silent = computed(() => filling.value && !progress.value && !seeding.value)
const silentFor = refDebounced(silent, 4000)
const online = useOnline()
const failure = computed(() => (error.value ? describeFailure(error.value) : null))
const footer = computed(() =>
  fillFooter({
    count: count.value,
    loaded: days.value.length,
    filling: filling.value,
    progress: progress.value,
    seeding: seeding.value,
    waiting: silent.value && silentFor.value,
    offline: !online.value,
    failure: failure.value,
    atStart: atStart.value,
    page: BREADTH_PAGE,
    longest: {
      period: BREADTH_PERIODS.at(-1)!,
      days: days.value.filter((day) => day.lines.at(-1)).length,
    },
    source: exchange.value.source,
    start: marketDaysStart(props.venue),
  }),
)
/** Long enough to walk away from; the one day a normal visit adds is not. */
const longWait = computed(
  () =>
    footer.value.state === 'loading' &&
    progress.value !== null &&
    count.value - progress.value.saved > 4,
)
const slots = computed(() => (atStart.value ? days.value.length : count.value))

/** For screen readers: the count on screen changes every few seconds, this only with the state. */
const announcement = computed(() => {
  const { state, text } = footer.value
  if (state === 'loading') return longWait.value ? '正在載入每日收盤' : ''
  return state === 'load' ? '' : text
})

const showDays = ref(false)
const newestFirst = computed(() => days.value.toReversed())
</script>

<template>
  <section aria-labelledby="detail-ma-breadth" class="mt-3 border-t pb-3">
    <PostCloseHeading
      id="detail-ma-breadth"
      title="站上均線家數"
      :help="MA_BREADTH_HELP"
      :note="note"
      :cadence="exchange.market"
    />
    <p class="sr-only" aria-live="polite">{{ announcement }}</p>
    <template v-if="days.length > 0">
      <StateLine v-if="stateLine" :text="stateLine" />
      <div :class="CHIPS_GRID" class="h-6 text-2xs text-subtle-foreground">
        <span>單位 家</span>
        <span />
        <span class="text-right">站上</span>
        <span class="text-right">跌破</span>
        <Tooltip text="站上 ÷（站上 + 跌破）">
          <span class="text-right">站上比例</span>
        </Tooltip>
      </div>
      <div v-for="row in rows" :key="row.period" :class="CHIPS_GRID" class="h-6 text-xs">
        <span class="text-muted-foreground">{{ row.period }}日線</span>
        <template v-if="row.counts">
          <div
            class="flex h-1 gap-px overflow-hidden rounded-sm"
            :class="row.counts.share === null && 'bg-border'"
            aria-hidden="true"
          >
            <template v-if="row.counts.share !== null">
              <div class="bg-up" :style="{ width: `${row.counts.share * 100}%` }" />
              <div class="flex-1 bg-down" />
            </template>
          </div>
          <span class="text-right font-medium text-up">{{ formatCount(row.counts.above) }}</span>
          <span class="text-right font-medium text-down">{{ formatCount(row.counts.below) }}</span>
          <Tooltip :text="row.counts.hint">
            <span class="text-right">{{ formatShare(row.counts.share) }}</span>
          </Tooltip>
        </template>
        <span v-else class="col-span-4 text-right text-2xs text-subtle-foreground">
          還差 {{ row.short }} 天的收盤，載入後顯示
        </span>
      </div>

      <MaBreadthChart
        class="mt-1"
        :days="days"
        :slots="slots"
        :periods="BREADTH_PERIODS"
        :index-id="indexId"
        :index-name="exchange.index"
        :closes="closes"
        :year="year"
        :expanded="expanded"
      />
      <button
        v-if="footer.state === 'failed'"
        type="button"
        :class="CHIPS_MORE"
        class="h-auto min-h-7 px-3 py-1"
        @click="retry"
      >
        {{ footer.text }}
      </button>
      <HistoryFooter
        v-else
        :state="footer.state === 'offline' ? 'loading' : footer.state"
        :status="footer.text"
        :load-label="footer.text"
        quiet
        @load="loadMore"
      />
      <p v-if="longWait" class="px-3 pb-1 text-center text-2xs text-subtle-foreground">
        關掉也沒關係，載入過的會留在這台電腦，下次接著載入。
      </p>

      <button
        type="button"
        class="flex h-7 w-full items-center gap-0.5 px-3 text-2xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        :aria-expanded="showDays"
        @click="showDays = !showDays"
      >
        <ChevronRight
          class="-ml-1 size-3 shrink-0 text-subtle-foreground transition-transform motion-reduce:transition-none"
          :class="showDays && 'rotate-90'"
          aria-hidden="true"
        />
        每日數字
      </button>
      <template v-if="showDays">
        <div :class="CHIPS_GRID" class="h-6 text-2xs text-subtle-foreground">
          <span>收盤日</span>
          <Tooltip text="上漲家數 − 下跌家數">
            <span class="text-right">漲跌差</span>
          </Tooltip>
          <Tooltip
            v-for="period in BREADTH_PERIODS"
            :key="period"
            :text="`收盤站上 ${period} 日線的比例`"
          >
            <span class="text-right">{{ period }}日線</span>
          </Tooltip>
        </div>
        <div v-for="day in newestFirst" :key="day.date" :class="CHIPS_GRID" class="h-6 text-xs">
          <span class="text-muted-foreground">{{ datedIn(day.date, year) }}</span>
          <Tooltip :text="day.moves ? `上漲 ${day.moves.up}、下跌 ${day.moves.down}` : undefined">
            <span class="text-right" :class="trendClass(netMoves(day))">{{
              formatSignedCount(netMoves(day))
            }}</span>
          </Tooltip>
          <span v-for="(line, i) in day.lines" :key="i" class="text-right">{{
            formatShare(aboveShare(line))
          }}</span>
        </div>
      </template>

      <p class="mt-1 px-3 text-2xs text-subtle-foreground">
        比的是還原除權息後的收盤價，只算{{ exchange.stocks }}，不含 ETF、特別股。站上比例是站上
        ÷（站上 + 跌破），剛好在均線上、上市天數不足的不列入。來自{{ exchange.source }}。
      </p>
    </template>

    <p v-else-if="footer.state === 'offline'" class="px-3 text-xs text-muted-foreground">
      目前沒有網路。連上後會開始載入每日收盤。
    </p>
    <template v-else-if="filling && !failure">
      <p class="px-3 text-xs text-muted-foreground">
        {{ footer.text }}
      </p>
      <p v-if="longWait" class="px-3 pt-1 text-2xs text-subtle-foreground">
        關掉也沒關係，載入過的會留在這台電腦，下次接著載入。
      </p>
      <div class="space-y-2.5 px-3 pt-3" aria-label="載入中">
        <Skeleton v-for="period in BREADTH_PERIODS" :key="period" class="h-3 w-full" />
        <Skeleton class="h-32 w-full" />
      </div>
    </template>
    <ChipsState
      v-else
      :pending="pending && !failure"
      :error="error"
      error-title="無法取得每日收盤"
      :empty="`${exchange.source}沒有回傳每日收盤`"
      :rows="3"
      @retry="retry"
    />
  </section>
</template>
