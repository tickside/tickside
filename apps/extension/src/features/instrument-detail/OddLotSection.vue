<script setup lang="ts">
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { describeFailure } from '@/queries/errors'
import { useOddLotIntraday } from '@/queries/odd-lot'
import { formatCompact, formatPercent, formatPriceOf, trendClass } from '@/ui/format'
import ErrorState from '@/ui/loading/ErrorState.vue'
import Skeleton from '@/ui/loading/Skeleton.vue'

import OrderBook from './OrderBook.vue'
import { fullStamp, stampLabel } from './stamps'

/**
 * 盤中零股: the intraday odd-lot session (09:00–13:30, matched about once a minute), a book of its
 * own quoted in shares. Same anatomy as 報價 and 最佳五檔 above it, with 股 written on every size.
 */
/** `compact`: a half zone, the figures without the odd-lot book (it waits for the expanded zone). */
const props = defineProps<{ instrumentId: InstrumentId; compact?: boolean }>()

const odd = useOddLotIntraday(() => props.instrumentId)
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const book = computed(() => odd.data.value ?? null)

const stamp = computed(() => {
  const time = book.value?.time ?? 0
  const label = stampLabel(time, now.value)
  return (
    label && {
      label: `${label} 更新`,
      hint: `盤中零股 09:00–13:30，約每分鐘撮合一次；最後更新 ${fullStamp(time)}。量的單位是股`,
    }
  )
})

const stats = computed(() => {
  const b = book.value
  if (!b) return []
  const move = b.price === null ? null : b.price - b.prevClose
  return [
    {
      label: '成交',
      value: formatPriceOf(props.instrumentId, b.price),
      tone: trendClass(move),
      hint: b.price === null ? '今天還沒有撮合成交' : '最近一次撮合的成交價',
    },
    {
      label: '漲跌幅',
      value: formatPercent(move === null ? null : move / b.prevClose),
      tone: trendClass(move),
      hint: '對參考價（昨收）',
    },
    {
      label: '成交量',
      value: b.volume === null ? '—' : `${formatCompact(b.volume)} 股`,
      tone: '',
      hint: '今天累計，單位是股',
    },
  ]
})
const hasDepth = computed(() => (book.value?.bids.length ?? 0) + (book.value?.asks.length ?? 0) > 0)
</script>

<template>
  <section aria-labelledby="detail-odd-lot" class="border-t">
    <h2
      id="detail-odd-lot"
      class="flex h-8 items-center justify-between gap-2 px-3 text-2xs font-medium text-muted-foreground"
    >
      盤中零股
      <span v-if="stamp" class="truncate font-normal text-subtle-foreground" :title="stamp.hint">{{
        stamp.label
      }}</span>
    </h2>
    <div class="@container px-3 pb-3">
      <template v-if="book">
        <dl
          class="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs @[30rem]:grid-cols-4 @[30rem]:gap-x-4"
        >
          <div
            v-for="stat in stats"
            :key="stat.label"
            class="flex justify-between gap-2"
            :title="stat.hint"
          >
            <dt class="text-muted-foreground">{{ stat.label }}</dt>
            <dd :class="stat.tone">{{ stat.value }}</dd>
          </div>
        </dl>
        <OrderBook
          v-if="hasDepth && !compact"
          class="mt-3"
          :instrument-id="instrumentId"
          :quote="book"
          unit="股"
        />
      </template>
      <ErrorState
        v-else-if="odd.isError.value"
        class="h-auto"
        title="無法取得盤中零股"
        :detail="describeFailure(odd.error.value, odd.dataUpdatedAt.value)"
        @retry="odd.refetch()"
      />
      <p v-else-if="odd.isSuccess.value" class="text-2xs text-subtle-foreground">
        證交所沒有這檔的盤中零股資料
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
