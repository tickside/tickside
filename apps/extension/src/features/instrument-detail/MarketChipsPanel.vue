<script setup lang="ts">
import { computed } from 'vue'

import { TAIEX, TX_NEAR } from '@tickside/core/domain/instrument'
import { useMarketCalendars } from '@/queries/calendars'
import { describeFailure } from '@/queries/errors'
import {
  useFuturesInstitutional,
  useMarketInstitutional,
  usePutCallRatio,
} from '@/queries/market-chips'
import { useQuotes } from '@/queries/quotes'
import { formatPriceOf, formatSigned, trendClass } from '@/ui/format'
import ErrorState from '@/ui/loading/ErrorState.vue'
import Skeleton from '@/ui/loading/Skeleton.vue'

import {
  formatCount,
  formatRatio,
  formatSignedCount,
  formatSignedYi,
  formatYi,
  postCloseNote,
  shortDate,
} from './chips-format'
import PostCloseHeading from './PostCloseHeading.vue'

/**
 * The 籌碼 tab of TAIEX and TAIEX futures: the market's post-close positioning (institutional
 * buy/sell on TWSE, their TX futures positions, the options put/call ratios) and the live
 * futures basis. A lazy chunk; nothing here is fetched until the tab opens.
 */
const institutional = useMarketInstitutional()
const futures = useFuturesInstitutional()
const putCall = usePutCallRatio()
const calendars = useMarketCalendars()
// One of the pair is the page's own instrument, so this adds a single quote request per poll.
const quotes = useQuotes([TAIEX, TX_NEAR])

const institutionalNote = computed(() => {
  const data = institutional.data.value
  return data ? postCloseNote('institutional', data.date, new Date(), calendars.value.tse) : null
})
const dateOnly = (date: string | undefined) =>
  date ? { date: shortDate(date), note: null, late: false } : null

const GROUPS = [
  { key: 'foreign', label: '外資' },
  { key: 'trust', label: '投信' },
  { key: 'dealer', label: '自營商' },
] as const
const institutionalRows = computed(() => {
  const data = institutional.data.value
  if (!data) return []
  return [...GROUPS, { key: 'total', label: '合計' } as const].map(({ key, label }) => ({
    key,
    label,
    flow: data[key],
  }))
})
const futuresRows = computed(() => {
  const data = futures.data.value
  return data ? GROUPS.map(({ key, label }) => ({ key, label, position: data[key] })) : []
})

const basis = computed(() => {
  const spot = quotes.data.value[TAIEX]?.price
  const tx = quotes.data.value[TX_NEAR]?.price
  return spot == null || tx == null ? null : { tx, spot, value: tx - spot }
})

/**
 * One figure grid for the whole tab, as in ChipsPanel: a label column and four right-aligned number
 * columns (at most 6rem). Tables with fewer figures leave the leading number columns empty, so
 * every right edge in the tab lines up.
 */
const grid =
  'grid grid-cols-[minmax(3rem,1fr)_repeat(4,minmax(0,6rem))] items-center gap-x-2 px-3 whitespace-nowrap'
</script>

<template>
  <div class="@container pb-3">
    <section aria-labelledby="market-institutional">
      <PostCloseHeading
        id="market-institutional"
        title="三大法人買賣（上市）"
        :note="institutionalNote"
      />
      <template v-if="institutional.data.value">
        <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
          <span class="col-span-2">單位 億元</span>
          <span class="text-right">買進</span>
          <span class="text-right">賣出</span>
          <span class="text-right">買賣超</span>
        </div>
        <div
          v-for="row in institutionalRows"
          :key="row.key"
          :class="[grid, row.key === 'total' && 'border-t']"
          class="h-6 text-xs"
        >
          <span
            class="col-span-2 text-muted-foreground"
            :class="row.key === 'total' && 'font-medium text-foreground'"
            >{{ row.label }}</span
          >
          <span class="text-right">{{ formatYi(row.flow.buy) }}</span>
          <span class="text-right">{{ formatYi(row.flow.sell) }}</span>
          <span class="text-right" :class="trendClass(row.flow.net)">
            {{ formatSignedYi(row.flow.net) }}
          </span>
        </div>
      </template>
      <div
        v-else-if="institutional.isPending.value"
        class="space-y-2.5 px-3 py-1"
        aria-label="載入中"
      >
        <div v-for="n in 4" :key="n" class="flex justify-between gap-3">
          <Skeleton class="h-3 w-10" />
          <Skeleton class="h-3 w-40" />
        </div>
      </div>
      <ErrorState
        v-else-if="institutional.isError.value"
        title="無法取得法人買賣金額"
        :detail="describeFailure(institutional.error.value)"
        @retry="institutional.refetch()"
      />
      <p v-else class="px-3 pb-3 text-xs text-muted-foreground">證交所還沒有法人買賣資料</p>
    </section>

    <section aria-labelledby="market-futures" class="mt-3 border-t">
      <PostCloseHeading
        id="market-futures"
        title="台指期法人"
        :note="dateOnly(futures.data.value?.date)"
      />
      <template v-if="futures.data.value">
        <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
          <span>單位 口</span>
          <span class="text-right">交易淨額</span>
          <span class="text-right">多單</span>
          <span class="text-right">空單</span>
          <span class="text-right">未平倉淨額</span>
        </div>
        <div v-for="row in futuresRows" :key="row.key" :class="grid" class="h-6 text-xs">
          <span class="text-muted-foreground">{{ row.label }}</span>
          <span class="text-right" :class="trendClass(row.position.tradedNet)">
            {{ formatSignedCount(row.position.tradedNet) }}
          </span>
          <span class="text-right">{{ formatCount(row.position.openLong) }}</span>
          <span class="text-right">{{ formatCount(row.position.openShort) }}</span>
          <span class="text-right font-medium" :class="trendClass(row.position.openNet)">
            {{ formatSignedCount(row.position.openNet) }}
          </span>
        </div>
      </template>
      <div v-else-if="futures.isPending.value" class="space-y-2.5 px-3 py-1" aria-label="載入中">
        <div v-for="n in 3" :key="n" class="flex justify-between gap-3">
          <Skeleton class="h-3 w-10" />
          <Skeleton class="h-3 w-40" />
        </div>
      </div>
      <ErrorState
        v-else-if="futures.isError.value"
        title="無法取得期貨法人資料"
        :detail="describeFailure(futures.error.value)"
        @retry="futures.refetch()"
      />
      <p v-else class="px-3 pb-3 text-xs text-muted-foreground">期交所沒有台指期的法人資料</p>
      <!-- Live, unlike the positions above: its own sub-heading so their date does not cover it. -->
      <template v-if="basis">
        <h3 class="mt-1 flex h-7 items-center px-3 text-2xs font-medium text-muted-foreground">
          期現價差
        </h3>
        <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
          <span class="col-span-2">單位 點</span>
          <span class="text-right">台指期近月</span>
          <span class="text-right">加權指數</span>
          <span class="text-right">價差</span>
        </div>
        <div :class="grid" class="h-6 text-xs">
          <span class="col-span-2 text-muted-foreground">即時</span>
          <span class="text-right">{{ formatPriceOf(TX_NEAR, basis.tx) }}</span>
          <span class="text-right">{{ formatPriceOf(TAIEX, basis.spot) }}</span>
          <span class="text-right font-medium">{{ formatSigned(basis.value) }}</span>
        </div>
      </template>
    </section>

    <section aria-labelledby="market-putcall" class="mt-3 border-t">
      <PostCloseHeading
        id="market-putcall"
        title="選擇權 Put/Call 比"
        :note="dateOnly(putCall.data.value?.latest.date)"
      />
      <template v-if="putCall.data.value">
        <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
          <span class="col-span-3" />
          <span class="text-right">{{ shortDate(putCall.data.value.latest.date) }}</span>
          <span class="text-right">{{
            putCall.data.value.previous ? shortDate(putCall.data.value.previous.date) : '前一日'
          }}</span>
        </div>
        <div
          v-for="row in [
            { label: '未平倉', key: 'openInterestRatio' },
            { label: '成交量', key: 'volumeRatio' },
          ] as const"
          :key="row.key"
          :class="grid"
          class="h-6 text-xs"
        >
          <span class="col-span-3 text-muted-foreground">{{ row.label }}</span>
          <span class="text-right">{{ formatRatio(putCall.data.value.latest[row.key]) }}</span>
          <span class="text-right text-muted-foreground">{{
            formatRatio(putCall.data.value.previous?.[row.key])
          }}</span>
        </div>
      </template>
      <div v-else-if="putCall.isPending.value" class="space-y-2.5 px-3 py-1" aria-label="載入中">
        <div v-for="n in 2" :key="n" class="flex justify-between gap-3">
          <Skeleton class="h-3 w-12" />
          <Skeleton class="h-3 w-32" />
        </div>
      </div>
      <ErrorState
        v-else-if="putCall.isError.value"
        title="無法取得 Put/Call 比"
        :detail="describeFailure(putCall.error.value)"
        @retry="putCall.refetch()"
      />
      <p v-else class="px-3 pb-3 text-xs text-muted-foreground">期交所沒有 Put/Call 比資料</p>
    </section>
  </div>
</template>
