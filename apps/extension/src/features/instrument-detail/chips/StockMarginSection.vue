<script setup lang="ts">
import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { useMarketCalendars } from '@/queries/calendars'
import { useStockMargin } from '@/queries/chips'

import { MARGIN_HELP } from '../chart-help'
import ChipsState from './ChipsState.vue'
import { formatCount, formatRatio, formatSignedCount, inWan, postCloseNote } from './chips-format'
import { CHIPS_GRID as grid } from './grid'
import PostCloseHeading from './PostCloseHeading.vue'

/** A stock's 融資融券 and 借券賣出: balances and their changes, then the two ratios. */
const props = defineProps<{ instrumentId: InstrumentId }>()

const margin = useStockMargin(() => props.instrumentId)
const calendars = useMarketCalendars()

const note = computed(() => {
  const view = margin.data.value
  return view ? postCloseNote('margin', view.summary.date, new Date(), calendars.value.tse) : null
})

const rows = computed(() => {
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

const wan = computed(() => ({
  balance: inWan(rows.value.map((r) => r.balance)),
  day: inWan(rows.value.map((r) => r.day)),
  d5: inWan(rows.value.map((r) => r.d5)),
  d20: inWan(rows.value.map((r) => r.d20)),
}))
</script>

<template>
  <section aria-labelledby="chips-margin">
    <PostCloseHeading id="chips-margin" title="融資融券" :note="note" :help="MARGIN_HELP" />
    <template v-if="margin.data.value">
      <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
        <span>單位 張</span>
        <span class="text-right">餘額</span>
        <span class="text-right">當日增減</span>
        <span class="text-right">5 日</span>
        <span class="text-right">20 日</span>
      </div>
      <div v-for="row in rows" :key="row.label" :class="grid" class="h-6 text-xs">
        <span class="text-muted-foreground">{{ row.label }}</span>
        <span class="text-right">{{ formatCount(row.balance, wan.balance) }}</span>
        <span class="text-right">{{ formatSignedCount(row.day, wan.day) }}</span>
        <span class="text-right">{{ formatSignedCount(row.d5, wan.d5) }}</span>
        <span class="text-right">{{ formatSignedCount(row.d20, wan.d20) }}</span>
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
    <ChipsState
      v-else
      :pending="margin.isPending.value"
      :error="margin.error.value"
      error-title="無法取得資券資料"
      empty="這檔沒有信用交易資料"
      @retry="margin.refetch()"
    />
  </section>
</template>
