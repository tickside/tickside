<script setup lang="ts">
import { computed, ref } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import {
  BROKER_PERIODS,
  brokerRanking,
  useStockBrokers,
  type BrokerPeriod,
  type BrokerRow,
} from '@/queries/chips'
import { trendClass } from '@/ui/format'

import ChipsState from './ChipsState.vue'
import { formatCount, formatSignedCount, formatSignedRatio, inWan, shortDate } from './chips-format'
import { CHIPS_GRID as grid, CHIPS_MORE, CHIPS_SEGMENT, CHIPS_SUBHEADING } from './grid'
import PostCloseHeading from './PostCloseHeading.vue'

/**
 * Yahoo 主力進出: the 15 branches buying and the 15 selling the most each day. First the top-15
 * net and its share of the volume over 1, 5 and 20 days, then the branches over a chosen window.
 * Beyond one day a branch is seen only on the days it ranked, so those sums are approximate.
 */
/** `compact`: a half zone of the detail page, the first table only (ADR 0017). */
const props = defineProps<{ instrumentId: InstrumentId; compact?: boolean }>()

const brokers = useStockBrokers(() => props.instrumentId)

const SPANS = [1, 5, 20] as const
const latestDate = computed(() => brokers.data.value?.days.at(-1)?.date)
const netWan = computed(() => {
  const net = brokers.data.value?.net
  return net ? inWan(SPANS.map((n) => net[n])) : false
})

const period = ref<BrokerPeriod>(1)
const periods = computed(() => {
  const count = brokers.data.value?.days.length ?? 0
  return BROKER_PERIODS.filter((n) => n === 1 || n <= count)
})
const ranking = computed(() => {
  const days = brokers.data.value?.days
  return days ? brokerRanking(days, period.value) : null
})

const SHORT = 5
const showAll = ref(false)
const shown = (rows: BrokerRow[]) => (showAll.value ? rows : rows.slice(0, SHORT))
const longest = computed(() =>
  Math.max(ranking.value?.buyers.length ?? 0, ranking.value?.sellers.length ?? 0),
)
/** Over more than one day the list could run to hundreds of branches; 15 is enough. */
const LONG = 15
const sides = computed(() => {
  const r = ranking.value
  if (!r) return []
  return [
    { key: 'buy', label: '買超分點（張）', rows: shown(r.buyers.slice(0, LONG)) },
    { key: 'sell', label: '賣超分點（張）', rows: shown(r.sellers.slice(0, LONG)) },
  ]
})
const rowWan = computed(() => {
  const all = sides.value.flatMap((s) => s.rows)
  return {
    buy: inWan(all.map((r) => r.buy)),
    sell: inWan(all.map((r) => r.sell)),
    net: inWan(all.map((r) => r.net)),
  }
})
</script>

<template>
  <section aria-labelledby="chips-brokers">
    <PostCloseHeading
      id="chips-brokers"
      title="主力進出"
      :note="latestDate ? { date: shortDate(latestDate), note: null, late: false } : null"
    />
    <template v-if="brokers.data.value">
      <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
        <span class="col-span-2">單位 張</span>
        <span class="text-right">1 日</span>
        <span class="text-right">5 日</span>
        <span class="text-right">20 日</span>
      </div>
      <div :class="grid" class="h-6 text-xs">
        <span class="col-span-2 text-muted-foreground">主力買賣超</span>
        <span
          v-for="n in SPANS"
          :key="n"
          class="text-right"
          :class="trendClass(brokers.data.value.net[n])"
        >
          {{ formatSignedCount(brokers.data.value.net[n], netWan) }}
        </span>
      </div>
      <div :class="grid" class="h-6 text-xs">
        <span class="col-span-2 text-muted-foreground">集中度</span>
        <span
          v-for="n in SPANS"
          :key="n"
          class="text-right"
          :class="trendClass(brokers.data.value.concentration[n])"
        >
          {{ formatSignedRatio(brokers.data.value.concentration[n]) }}
        </span>
      </div>

      <template v-if="!compact">
        <div class="mt-1 flex h-8 items-center justify-between gap-2 pr-3">
          <h3 :class="CHIPS_SUBHEADING" class="h-auto">分點排行</h3>
          <div class="flex items-center gap-0.5" role="group" aria-label="期間">
            <button
              v-for="n in periods"
              :key="n"
              type="button"
              :class="CHIPS_SEGMENT"
              :aria-pressed="period === n"
              @click="period = n"
            >
              {{ n }} 日
            </button>
          </div>
        </div>
        <template v-for="side in sides" :key="side.key">
          <div
            :class="[grid, side.key === 'sell' && 'mt-2']"
            class="h-6 text-2xs text-subtle-foreground"
          >
            <template v-if="period === 1">
              <span class="col-span-2">{{ side.label }}</span>
              <span class="text-right">買進</span>
              <span class="text-right">賣出</span>
            </template>
            <template v-else>
              <span class="col-span-3">{{ side.label }}</span>
              <span class="text-right">上榜</span>
            </template>
            <span class="text-right">買賣超</span>
          </div>
          <div v-for="row in side.rows" :key="row.name" :class="grid" class="h-6 text-xs">
            <template v-if="period === 1">
              <span class="col-span-2 truncate text-muted-foreground">{{ row.name }}</span>
              <span class="text-right">{{ formatCount(row.buy, rowWan.buy) }}</span>
              <span class="text-right">{{ formatCount(row.sell, rowWan.sell) }}</span>
            </template>
            <template v-else>
              <span class="col-span-3 truncate text-muted-foreground">{{ row.name }}</span>
              <span class="text-right text-muted-foreground">{{ row.days }} 天</span>
            </template>
            <span class="text-right" :class="trendClass(row.net)">
              {{ formatSignedCount(row.net, rowWan.net) }}
            </span>
          </div>
          <p v-if="side.rows.length === 0" class="px-3 pb-1 text-xs text-muted-foreground">
            {{ side.key === 'buy' ? '沒有買超的分點' : '沒有賣超的分點' }}
          </p>
        </template>
        <button
          v-if="longest > SHORT"
          type="button"
          :class="CHIPS_MORE"
          @click="showAll = !showAll"
        >
          {{ showAll ? `只看前 ${SHORT} 名` : `顯示前 ${Math.min(longest, LONG)} 名` }}
        </button>
        <div class="space-y-0.5 px-3 pt-2 text-2xs text-subtle-foreground">
          <p>主力是每天買超、賣超各前 15 名的分點；集中度 = 主力買賣超 ÷ 同期成交量。</p>
          <p v-if="period > 1">
            多日合計只算分點擠進前 15 名的那幾天，是近似值，可能高估也可能低估。
          </p>
          <p v-if="brokers.data.value.volumeMissing">無法取得成交量，暫時算不出集中度。</p>
        </div>
      </template>
    </template>
    <ChipsState
      v-else
      :pending="brokers.isPending.value"
      :error="brokers.error.value"
      error-title="無法取得主力進出"
      empty="Yahoo 股市沒有這檔的主力進出資料"
      :rows="6"
      @retry="brokers.refetch()"
    />
  </section>
</template>
