<script setup lang="ts">
import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { describeFailure } from '@/queries/errors'
import { useOddLotAfterHours } from '@/queries/odd-lot'
import { formatCompact, formatPriceOf } from '@/ui/format'
import ErrorState from '@/ui/loading/ErrorState.vue'
import Skeleton from '@/ui/loading/Skeleton.vue'

import { auctionNote } from './stamps'

/**
 * 盤後零股: the single 14:30 auction. Post-close data, so the heading always carries the day it
 * describes, and until today's auction it is visibly an earlier day's. The price stays neutral:
 * which reference the auction's change is quoted against is not verified (DESIGN.md「詳情頁」).
 */
const props = defineProps<{ instrumentId: InstrumentId }>()

const { query, plan } = useOddLotAfterHours(() => props.instrumentId)
const auction = computed(() => query.data.value ?? null)
const note = computed(() => auctionNote(plan.value, auction.value))
const noteHint = '盤後零股 13:40–14:30 委託，14:30 一次撮合；這裡是最近一次撮合的結果。量的單位是股'

const price = (value: number | null) => formatPriceOf(props.instrumentId, value)
const stats = computed(() => {
  const a = auction.value
  if (!a) return []
  return [
    {
      label: '成交',
      value: a.price === null ? '沒有成交' : price(a.price),
      hint: '14:30 撮合的成交價',
    },
    {
      label: '成交量',
      value: a.volume === null ? '—' : `${formatCompact(a.volume)} 股`,
      hint: '撮合成交的股數',
    },
    { label: '委買價', value: price(a.bid), hint: '撮合後剩下的最高委買價' },
    { label: '委賣價', value: price(a.ask), hint: '撮合後剩下的最低委賣價' },
  ]
})

/** Without any result on screen: what the empty section is waiting for. */
const emptyText = computed(() =>
  plan.value.tradingDay && !plan.value.due
    ? '今日 14:30 撮合後顯示'
    : plan.value.waiting
      ? '今日結果尚未公布，每分鐘重查'
      : '查不到最近一次的撮合結果',
)
</script>

<template>
  <section aria-labelledby="detail-odd-lot-after" class="border-t">
    <h2
      id="detail-odd-lot-after"
      class="flex h-8 items-center justify-between gap-2 px-3 text-2xs font-medium text-muted-foreground"
    >
      盤後零股
      <span v-if="auction" class="truncate font-normal text-subtle-foreground" :title="noteHint">{{
        note.pending ? `${note.label} · ${note.pending}` : note.label
      }}</span>
    </h2>
    <div class="@container px-3 pb-3">
      <dl
        v-if="auction"
        class="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs @[30rem]:grid-cols-4 @[30rem]:gap-x-4"
      >
        <div
          v-for="stat in stats"
          :key="stat.label"
          class="flex justify-between gap-2"
          :title="stat.hint"
        >
          <dt class="text-muted-foreground">{{ stat.label }}</dt>
          <dd>{{ stat.value }}</dd>
        </div>
      </dl>
      <ErrorState
        v-else-if="query.isError.value"
        class="h-auto"
        title="無法取得盤後零股"
        :detail="describeFailure(query.error.value, query.dataUpdatedAt.value)"
        @retry="query.refetch()"
      />
      <p v-else-if="query.isSuccess.value" class="text-2xs text-subtle-foreground">
        {{ emptyText }}
      </p>
      <div v-else class="grid grid-cols-2 gap-x-6 gap-y-2.5 py-0.5" aria-label="載入中">
        <div v-for="n in 4" :key="n" class="flex justify-between gap-2">
          <Skeleton class="h-3 w-8" />
          <Skeleton class="h-3 w-14" />
        </div>
      </div>
    </div>
  </section>
</template>
