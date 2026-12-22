<script setup lang="ts">
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, ref, watch } from 'vue'

import type { DividendPayout } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import { useDividendHistory } from '@/queries/company-history'
import { formatPercent, formatPriceOf } from '@/ui/format'
import Tooltip from '@/ui/tooltip/Tooltip'

import ChipsState from '../chips/ChipsState.vue'
import { CHIPS_GRID as grid, CHIPS_MORE, CHIPS_SUBHEADING } from '../chips/grid'
import PostCloseHeading from '../chips/PostCloseHeading.vue'
import {
  exDateOf,
  fillInProgress,
  fillPercent,
  belowReference,
  type Trade,
  fillLabel,
  formatDollarSum,
  formatDollars,
  payoutLabel,
  trendText,
} from './fundamentals-format'

/**
 * 基本〔股利〕(an ETF's 〔配息〕): every payout Yahoo has (2330 back to 1992). On top, the newest
 * payout still filling (填息) against the live price; then each payout with its yield and how
 * many trading days the fill took; then the yearly sums, which Yahoo groups by the year the cash
 * is paid (a Q4 dividend counts toward the next year, data-sources §13).
 */
const props = defineProps<{
  instrumentId: InstrumentId
  /** Today's last trade, for the fill in progress; `null` before the first trade. */
  trade: Trade | null
  etf: boolean
}>()

const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const today = computed(() => taipeiDate(now.value))
const query = useDividendHistory(() => props.instrumentId, today)
const payouts = computed(() => query.data.value?.payouts ?? [])
const years = computed(() => query.data.value?.years ?? [])

const word = computed(() => (props.etf ? '配息' : '股利'))
const filling = computed(() => fillInProgress(payouts.value, props.trade))
/** The fill in progress as a percent; it takes the up colour once above 0 (owner 2026-12-10). */
const fillShown = computed(() => (filling.value ? fillPercent(filling.value.progress) : null))
/** A dollar gap without the tick's trailing zero (103, 0.35), unlike a price (103.0). */
const gapFormat = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 })
const gapText = (gap: number) => gapFormat.format(Math.abs(gap))
/** 貼息: the live price under the ex-dividend reference. */
const below = computed(() =>
  filling.value && props.trade ? belowReference(filling.value.payout, props.trade.price) : null,
)
const price = (value: number | null) => formatPriceOf(props.instrumentId, value)
const md = (iso: string | null | undefined) =>
  iso ? `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}` : '—'
const percent = (ratio: number | null) => (ratio === null ? '—' : `${(ratio * 100).toFixed(2)}%`)

// --- Payouts -------------------------------------------------------------------------------------
const SHORT_PAYOUTS = 8
const SHORT_YEARS = 5
const allPayouts = ref(false)
const allYears = ref(false)
watch(
  () => props.instrumentId,
  () => {
    allPayouts.value = false
    allYears.value = false
  },
)
const payoutRows = computed(() =>
  allPayouts.value ? payouts.value : payouts.value.slice(0, SHORT_PAYOUTS),
)
/** Full ex dates: most companies pay once a year, so year rows would double the table. */
const slashDate = (iso: string | null) =>
  iso ? `${iso.slice(0, 4)}/${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}` : '—'
const fill = (payout: DividendPayout) => fillLabel(payout, filling.value)
/** The fill column: the payout filling takes its trend; words are quieter than figures. */
const fillTone = (payout: DividendPayout) => {
  if (filling.value?.payout === payout) {
    return below.value ? trendText('down') : trendText(fillShown.value?.trend ?? null)
  }
  return payout.upcoming || !/\d/.test(fill(payout)) ? 'text-muted-foreground' : ''
}
/** 「配股 0.25 元（每千股 25 股）· 9/25 除權」 under a payout that has a stock dividend. */
const stockLine = (payout: DividendPayout) => {
  const stock = payout.stock
  if (!stock) return null
  const shares = Math.round(stock.amount * 100)
  return `配股 ${formatDollars(stock.amount)} 元（每千股 ${shares} 股）· ${md(stock.exDate)} 除權`
}
const fillTitle = (payout: DividendPayout) => {
  if (payout.upcoming) return '已公告，還沒除息'
  if (!payout.cash) return '只配股，沒有填息'
  if (payout.cash.recoveryDays != null)
    return `除息後 ${payout.cash.recoveryDays} 個交易日回到除息前收盤`
  if (filling.value?.payout === payout) {
    return below.value ? '現價低於除息參考價（除息前收盤減股利）：貼息' : '以現價計算的填息進度'
  }
  return payout.stock ? '配股的參考價還要除以新股數，這裡不計算進度' : '還沒回到除息前收盤'
}

// --- Years ---------------------------------------------------------------------------------------
const yearRows = computed(() => (allYears.value ? years.value : years.value.slice(0, SHORT_YEARS)))
/** Years whose sum includes an announced payout (its cash is paid that year). */
const announcedYears = computed(
  () =>
    new Set(
      payouts.value
        .filter((p) => p.upcoming && p.cash?.payDate)
        .map((p) => p.cash!.payDate!.slice(0, 4)),
    ),
)
</script>

<template>
  <section aria-labelledby="fund-dividends">
    <PostCloseHeading id="fund-dividends" :title="`${word}歷史`" />
    <template v-if="payouts.length > 0">
      <div v-if="filling && fillShown" class="px-3 pb-3 text-xs">
        <div class="flex items-baseline justify-between gap-2">
          <span
            >{{ slashDate(filling.payout.cash!.exDate) }} 除息
            <span class="text-muted-foreground"
              >{{ formatDollars(filling.payout.cash!.amount) }} 元</span
            ></span
          >
          <span v-if="below" class="font-medium"
            >貼息 <span :class="trendText('down')">{{ formatPercent(below.ratio) }}</span></span
          >
          <span v-else class="font-medium"
            >填息 <span :class="trendText(fillShown.trend)">{{ fillShown.percent }}%</span></span
          >
        </div>
        <div
          class="mt-1 h-1 overflow-hidden rounded-sm bg-border"
          role="progressbar"
          aria-label="填息進度"
          :aria-valuenow="fillShown.percent"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <div
            class="h-full"
            :class="fillShown.trend === 'down' ? 'bg-down' : 'bg-up'"
            :style="{ width: `${Math.max(fillShown.percent, 0)}%` }"
          />
        </div>
        <p v-if="below" class="mt-1 text-2xs text-subtle-foreground">
          除息參考價 {{ price(below.reference) }}（除息前收盤
          {{ price(filling.payout.previousClose) }} 減股利），現價
          {{ price(props.trade?.price ?? null) }}，低於參考價
          {{ gapText(below.gap) }} 元：貼息。回到除息前收盤算填息。
        </p>
        <p v-else class="mt-1 text-2xs text-subtle-foreground">
          除息前收盤 {{ price(filling.payout.previousClose) }}，現價
          {{ price(props.trade?.price ?? null) }}；回到除息前收盤算填息。
        </p>
      </div>

      <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
        <span class="col-span-2">單位 元</span>
        <span class="text-right">現金</span>
        <span class="text-right">殖利率</span>
        <span class="text-right">填息</span>
      </div>
      <template
        v-for="(payout, i) in payoutRows"
        :key="`${payout.fiscalYear}-${payout.period}-${i}`"
      >
        <div :class="grid" class="h-6 text-xs">
          <Tooltip :text="`${payoutLabel(payout)}的${word}`">
            <span class="col-span-2 truncate">
              <span :class="payout.upcoming ? 'font-medium' : 'text-muted-foreground'">{{
                slashDate(exDateOf(payout))
              }}</span>
              <!-- Below 22rem only the date fits; the fiscal period moves to the hover and the reader. -->
              <span class="ml-1.5 hidden text-2xs text-subtle-foreground @[22rem]:inline">{{
                payoutLabel(payout)
              }}</span>
              <span class="sr-only @[22rem]:hidden">{{ payoutLabel(payout) }}</span>
            </span>
          </Tooltip>
          <span class="text-right">{{ formatDollars(payout.cash?.amount ?? null) }}</span>
          <span class="text-right">{{ percent(payout.cashYield) }}</span>
          <Tooltip :text="fillTitle(payout)">
            <span class="text-right" :class="fillTone(payout)">{{ fill(payout) }}</span>
          </Tooltip>
        </div>
        <p v-if="payout.stock" class="-mt-1 h-5 px-3 text-2xs text-subtle-foreground">
          {{ stockLine(payout) }}
        </p>
      </template>
      <button
        v-if="payouts.length > SHORT_PAYOUTS"
        type="button"
        :class="CHIPS_MORE"
        @click="allPayouts = !allPayouts"
      >
        {{ allPayouts ? `只看近 ${SHORT_PAYOUTS} 次` : `顯示全部 ${payouts.length} 次` }}
      </button>

      <h3 :class="CHIPS_SUBHEADING" class="mt-1">每年合計（依現金發放年度）</h3>
      <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
        <span class="col-span-2">單位 元</span>
        <span class="text-right">現金</span>
        <span class="text-right">股票</span>
        <span class="text-right">殖利率</span>
      </div>
      <div v-for="year in yearRows" :key="year.year" :class="grid" class="h-6 text-xs">
        <span class="col-span-2 truncate text-muted-foreground"
          >{{ year.year }}
          <span v-if="announcedYears.has(year.year)" class="ml-1 text-2xs text-subtle-foreground"
            >含已公告</span
          ></span
        >
        <span class="text-right">{{ formatDollarSum(year.cash) }}</span>
        <span class="text-right">{{ year.stock ? formatDollarSum(year.stock) : '—' }}</span>
        <span class="text-right">{{ percent(year.cashYield) }}</span>
      </div>
      <button
        v-if="years.length > SHORT_YEARS"
        type="button"
        :class="CHIPS_MORE"
        @click="allYears = !allYears"
      >
        {{ allYears ? `只看近 ${SHORT_YEARS} 年` : `顯示全部 ${years.length} 年` }}
      </button>
      <p class="px-3 pt-2 pb-3 text-2xs text-subtle-foreground">
        殖利率是現金{{
          word
        }}除以除息前一天的收盤價；填息是除息後回到那個收盤價用了幾個交易日。每年合計依現金發放的年度，所以去年第四季的{{
          word
        }}算在今年。股票股利以面額計，1 元是每千股配 100 股。來自 Yahoo 股市。
      </p>
    </template>
    <ChipsState
      v-else
      :pending="query.isPending.value"
      :error="query.error.value"
      :error-title="`無法取得${word}歷史`"
      :empty="etf ? '這檔還沒有配過息' : '這檔還沒有配發過股利'"
      :rows="5"
      @retry="query.refetch()"
    />
  </section>
</template>
