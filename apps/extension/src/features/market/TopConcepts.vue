<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'
import { computed } from 'vue'

import { TAIEX } from '@tickside/core/domain/instrument'
import type { StockGroup } from '@tickside/core/domain/stock-groups'
import { describeFailure } from '@/queries/errors'
import { useMarketPhases } from '@/queries/market-phase'
import { useTopConcepts } from '@/queries/sectors'
import { formatPercent, trendClass } from '@/ui/format'
import Skeleton from '@/ui/loading/Skeleton.vue'

/**
 * Yahoo's five concepts with today's best change: the one way into the concept list that knows
 * how they move, at the cost of one small request (ranking all 101 would take one per group).
 */
const emit = defineEmits<{ select: [group: StockGroup] }>()

const top = useTopConcepts()

const timeFormat = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
// The answer carries no date: outside the session it is the last trading day's ranking, so the
// fetch time would read as today's.
const phaseOf = useMarketPhases()
const trading = computed(() => phaseOf.value(TAIEX).trading)
const asOf = computed(() =>
  !trading.value
    ? '最近交易日'
    : top.dataUpdatedAt.value
      ? timeFormat.format(top.dataUpdatedAt.value)
      : null,
)
const HINT =
  'Yahoo 股市依最近一個交易日（盤中就是今天）的漲跌幅選出的 5 個概念。數字是 Yahoo 算的有成交成分股漲跌幅的簡單平均（每檔權重相同，不是指數），含興櫃股；打開後 tickside 只算上市、上櫃，用當下的報價重算，所以會有差異'
</script>

<template>
  <section aria-labelledby="groups-top">
    <h2
      id="groups-top"
      class="flex h-7 items-center justify-between gap-2 px-3 text-2xs font-medium text-muted-foreground"
    >
      <span :title="HINT">{{ trading ? '今日最強' : '最強概念' }}</span>
      <span v-if="asOf" class="font-normal text-subtle-foreground" :title="HINT"
        >Yahoo 排行 · {{ asOf }}</span
      >
    </h2>
    <ul v-if="top.data.value?.length" class="divide-y border-y">
      <li v-for="entry in top.data.value" :key="entry.group.name">
        <button
          type="button"
          class="flex h-8 w-full items-center gap-2 px-3 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-offset-[-2px]"
          :title="entry.group.name"
          @click="emit('select', entry.group)"
        >
          <span class="min-w-0 flex-1 truncate text-sm">{{ entry.group.name }}</span>
          <span
            class="w-14 shrink-0 text-right text-xs font-medium"
            :class="trendClass(entry.changeRatio)"
            :title="HINT"
            >{{ formatPercent(entry.changeRatio) }}</span
          >
          <ChevronRight class="size-3.5 shrink-0 text-subtle-foreground" aria-hidden="true" />
        </button>
      </li>
    </ul>
    <p
      v-else-if="top.isError.value"
      class="flex items-center justify-between gap-2 border-y px-3 py-2 text-2xs text-subtle-foreground"
    >
      <span
        >無法取得今日最強的概念：{{
          describeFailure(top.error.value, top.dataUpdatedAt.value)
        }}</span
      >
      <button
        type="button"
        class="h-6 shrink-0 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
        @click="top.refetch()"
      >
        重試
      </button>
    </p>
    <p v-else-if="top.isSuccess.value" class="border-y px-3 py-2 text-2xs text-subtle-foreground">
      Yahoo 今天還沒有概念的排行
    </p>
    <div v-else class="divide-y border-y" aria-label="載入中">
      <div v-for="n in 5" :key="n" class="flex h-8 items-center justify-between px-3">
        <Skeleton class="h-3.5 w-24" />
        <Skeleton class="h-3 w-10" />
      </div>
    </div>
  </section>
</template>
