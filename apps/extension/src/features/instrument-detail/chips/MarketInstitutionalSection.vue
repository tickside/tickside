<script setup lang="ts">
import { computed } from 'vue'

import { taipeiDate } from '@tickside/core/domain/market'
import { previousTaiwanTradingDate } from '@tickside/core/domain/publication'
import { useMarketCalendars } from '@/queries/calendars'
import { useMarketInstitutional, type ListingMarket } from '@/queries/market-chips'
import { trendClass } from '@/ui/format'

import ChipsState from './ChipsState.vue'
import { formatSignedYi, formatYi, postCloseNote } from './chips-format'
import { CHIPS_GRID as grid } from './grid'
import InstitutionalHistory from './InstitutionalHistory.vue'
import PostCloseHeading from './PostCloseHeading.vue'

/**
 * The three institutional groups' buying and selling on one exchange, NT$ 億元: the latest day,
 * then the paged history by day, week or month.
 */
/** `compact`: a half zone of the detail page, the first table only (ADR 0017). */
const props = defineProps<{ market: ListingMarket; compact?: boolean }>()

const institutional = useMarketInstitutional(() => props.market)
const calendars = useMarketCalendars()

const LISTING = {
  twse: { label: '上市', source: '證交所' },
  tpex: { label: '上櫃', source: '櫃買中心' },
}
const listing = computed(() => LISTING[props.market])

const note = computed(() => {
  const data = institutional.data.value
  return data ? postCloseNote('institutional', data.date, new Date(), calendars.value.tse) : null
})

/** Where the daily history starts: the latest day, or the trading day before today if unknown. */
const latestDay = computed(() => {
  if (institutional.data.value) return institutional.data.value.date
  if (institutional.isError.value) {
    return previousTaiwanTradingDate(taipeiDate(new Date()), calendars.value.tse)
  }
  return null
})

const ROWS = [
  { key: 'foreign', label: '外資' },
  { key: 'trust', label: '投信' },
  { key: 'dealer', label: '自營商' },
  { key: 'total', label: '合計' },
] as const
const rows = computed(() => {
  const data = institutional.data.value
  return data ? ROWS.map(({ key, label }) => ({ key, label, flow: data[key] })) : []
})
</script>

<template>
  <section :aria-labelledby="`market-institutional-${market}`">
    <PostCloseHeading
      :id="`market-institutional-${market}`"
      :title="`三大法人買賣（${listing.label}）`"
      :note="note"
    />
    <template v-if="institutional.data.value">
      <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
        <span class="col-span-2">單位 億元</span>
        <span class="text-right">買進</span>
        <span class="text-right">賣出</span>
        <span class="text-right">買賣超</span>
      </div>
      <div
        v-for="row in rows"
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
    <ChipsState
      v-else
      :pending="institutional.isPending.value"
      :error="institutional.error.value"
      error-title="無法取得法人買賣金額"
      :empty="`${listing.source}還沒有法人買賣資料`"
      @retry="institutional.refetch()"
    />
    <InstitutionalHistory
      v-if="!compact"
      :market="market"
      :latest-day="latestDay"
      :source="listing.source"
    />
  </section>
</template>
