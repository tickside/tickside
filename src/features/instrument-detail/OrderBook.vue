<script setup lang="ts">
import { computed } from 'vue'

import type { Quote } from '@/domain/quote'
import type { InstrumentId } from '@/domain/instrument'
import { formatCompact, formatPriceOf, trendClass } from '@/ui/format'

/** Five-level depth; bars are scaled to the largest size on either side. */
const props = defineProps<{ instrumentId: InstrumentId; quote: Quote }>()

const rows = computed(() => {
  const { bids, asks, prevClose } = props.quote
  const max = Math.max(1, ...bids.map((l) => l.size), ...asks.map((l) => l.size))
  return Array.from({ length: Math.max(bids.length, asks.length) }, (_, i) => ({
    bid: bids[i],
    ask: asks[i],
    bidWidth: `${((bids[i]?.size ?? 0) / max) * 100}%`,
    askWidth: `${((asks[i]?.size ?? 0) / max) * 100}%`,
    bidTone: bids[i] ? trendClass(bids[i].price - prevClose) : '',
    askTone: asks[i] ? trendClass(asks[i].price - prevClose) : '',
  }))
})

const totals = computed(() => ({
  bid: props.quote.bids.reduce((sum, l) => sum + l.size, 0),
  ask: props.quote.asks.reduce((sum, l) => sum + l.size, 0),
}))
</script>

<template>
  <div class="text-xs">
    <div class="mb-1 flex justify-between text-2xs text-subtle-foreground">
      <span>委買 {{ formatCompact(totals.bid) }}</span>
      <span>委賣 {{ formatCompact(totals.ask) }}</span>
    </div>
    <div v-for="(row, i) in rows" :key="i" class="grid grid-cols-2 gap-1">
      <div class="relative flex h-6 items-center justify-between px-1.5">
        <div class="absolute inset-y-0 right-0 bg-up-soft" :style="{ width: row.bidWidth }" />
        <span class="relative text-muted-foreground">{{
          row.bid ? formatCompact(row.bid.size) : ''
        }}</span>
        <span class="relative" :class="row.bidTone">{{
          row.bid ? formatPriceOf(instrumentId, row.bid.price) : ''
        }}</span>
      </div>
      <div class="relative flex h-6 items-center justify-between px-1.5">
        <div class="absolute inset-y-0 left-0 bg-down-soft" :style="{ width: row.askWidth }" />
        <span class="relative" :class="row.askTone">{{
          row.ask ? formatPriceOf(instrumentId, row.ask.price) : ''
        }}</span>
        <span class="relative text-muted-foreground">{{
          row.ask ? formatCompact(row.ask.size) : ''
        }}</span>
      </div>
    </div>
  </div>
</template>
