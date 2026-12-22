<script setup lang="ts">
import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'
import GroupBreadthStrip from '@/features/market/GroupBreadthStrip.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import { watchlistBreadth } from './group-strength'

/**
 * 整組漲跌 under a watchlist group's rows: the group read as a sector, from the quotes the list
 * already holds (no request). Taiwan stocks and ETFs only; nothing shows below three of them.
 */
const props = defineProps<{
  items: readonly InstrumentId[]
  quotes: Partial<Record<InstrumentId, Quote>>
}>()

const breadth = computed(() => watchlistBreadth(props.items, props.quotes))

const HINT =
  '這個群組裡上市、上櫃的股票與 ETF 今天的漲跌家數、漲跌停家數、平均與中位數，用清單的報價計算。指數、期貨、美股不算：漲跌停與交易時段不同，加在一起沒有意義；權證的漲跌幅是槓桿後的，會把平均拉偏，也不算。還沒有報價的也算在「不計」裡'
</script>

<template>
  <section v-if="breadth" aria-labelledby="watchlist-breadth" class="border-t">
    <Tooltip :text="HINT">
      <h2
        id="watchlist-breadth"
        class="flex h-7 items-center justify-between gap-2 px-3 text-2xs font-medium text-muted-foreground"
      >
        <span class="shrink-0">整組漲跌</span>
        <span class="min-w-0 truncate font-normal text-subtle-foreground"
          >台股 {{ breadth.total }} 檔{{
            breadth.others > 0 ? ` · 另 ${breadth.others} 檔不計` : ''
          }}</span
        >
      </h2>
    </Tooltip>
    <GroupBreadthStrip :breadth="breadth.breadth" :total="breadth.total" show-mean in-section />
  </section>
</template>
