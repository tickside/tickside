<script setup lang="ts">
import { usePutCallRatio } from '@/queries/market-chips'

import ChipsState from './ChipsState.vue'
import { formatRatio, shortDate } from './chips-format'
import { CHIPS_GRID as grid } from './grid'
import PostCloseHeading from './PostCloseHeading.vue'

/** TAIFEX's whole-market TXO put/call ratios, the latest day beside the one before. */
const putCall = usePutCallRatio()

const ROWS = [
  { label: '未平倉', key: 'openInterestRatio' },
  { label: '成交量', key: 'volumeRatio' },
] as const
</script>

<template>
  <section aria-labelledby="market-putcall">
    <PostCloseHeading
      id="market-putcall"
      title="選擇權 Put/Call 比"
      :note="
        putCall.data.value
          ? { date: shortDate(putCall.data.value.latest.date), note: null, late: false }
          : null
      "
    />
    <template v-if="putCall.data.value">
      <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
        <span class="col-span-3" />
        <span class="text-right">{{ shortDate(putCall.data.value.latest.date) }}</span>
        <span class="text-right">{{
          putCall.data.value.previous ? shortDate(putCall.data.value.previous.date) : '前一日'
        }}</span>
      </div>
      <div v-for="row in ROWS" :key="row.key" :class="grid" class="h-6 text-xs">
        <span class="col-span-3 text-muted-foreground">{{ row.label }}</span>
        <span class="text-right">{{ formatRatio(putCall.data.value.latest[row.key]) }}</span>
        <span class="text-right text-muted-foreground">{{
          formatRatio(putCall.data.value.previous?.[row.key])
        }}</span>
      </div>
    </template>
    <ChipsState
      v-else
      :pending="putCall.isPending.value"
      :error="putCall.error.value"
      error-title="無法取得 Put/Call 比"
      empty="期交所沒有 Put/Call 比資料"
      :rows="2"
      @retry="putCall.refetch()"
    />
  </section>
</template>
