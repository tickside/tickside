<script setup lang="ts">
import { computed } from 'vue'

import { amplitude } from '@/compute/quote-metrics'
import type { InstrumentId } from '@/domain/instrument'
import { marketOf } from '@/domain/market'
import type { Quote } from '@/domain/quote'
import { formatCompact, formatMagnitude, formatPriceOf, trendClass } from '@/ui/format'

const props = defineProps<{ instrumentId: InstrumentId; quote: Quote }>()

const price = (value: number | null) => formatPriceOf(props.instrumentId, value)

const stats = computed(() => {
  const q = props.quote
  const move = (value: number | null) => (value === null ? null : value - q.prevClose)
  const rows: { label: string; value: string; tone?: string }[] = [
    { label: '開盤', value: price(q.open), tone: trendClass(move(q.open)) },
    { label: '最高', value: price(q.high), tone: trendClass(move(q.high)) },
    { label: '最低', value: price(q.low), tone: trendClass(move(q.low)) },
    { label: '昨收', value: price(q.prevClose) },
    {
      label: '成交量',
      value: `${formatCompact(q.volume)} ${marketOf(props.instrumentId).volumeUnit}`,
    },
    { label: '振幅', value: formatMagnitude(amplitude(q)) },
  ]
  if (q.limitUp !== null) rows.push({ label: '漲停', value: price(q.limitUp), tone: 'text-up' })
  if (q.limitDown !== null) {
    rows.push({ label: '跌停', value: price(q.limitDown), tone: 'text-down' })
  }
  return rows
})
</script>

<template>
  <div class="@container">
    <dl class="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs @[30rem]:grid-cols-4 @[30rem]:gap-x-4">
      <div v-for="stat in stats" :key="stat.label" class="flex justify-between gap-2">
        <dt class="text-muted-foreground">{{ stat.label }}</dt>
        <dd :class="stat.tone">{{ stat.value }}</dd>
      </div>
    </dl>
  </div>
</template>
