<script setup lang="ts">
import { computed } from 'vue'

import type { PriceLevel, Quote } from '@tickside/core/domain/quote'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { cn } from '@/ui/cn'
import { formatCompact, formatPriceOf, trendClass } from '@/ui/format'
import Tooltip from '@/ui/tooltip/Tooltip'

import { formatCount, inWan } from './chips/chips-format'
import { levelLimit } from './order-book'

/**
 * Five-level depth; bars are scaled to the largest size on either side. Takes a board-lot quote
 * or the odd-lot book. Each side's sizes are one column, so 萬 is decided per column (a million
 * shares is common in the odd-lot book), never per value.
 */
const props = defineProps<{
  instrumentId: InstrumentId
  /** The odd-lot book's limits are the board lot's (`domain/odd-lot.ts`). */
  quote: Pick<Quote, 'bids' | 'asks' | 'prevClose' | 'limitUp' | 'limitDown'>
  /** The sizes' unit, written on the totals: 張, 口, or 股 for odd lots beside the board lots. */
  unit: string
}>()

/** Market orders (市價) carry no price of their own, so they get a label and no trend colour. */
const priceText = (level: PriceLevel) =>
  level.price === 'market' ? '市價' : formatPriceOf(props.instrumentId, level.price)
/**
 * A level at the limit price is inverted like 明細 and 分價 (DESIGN.md「最佳五檔」); `side` is where
 * the price sits in its half, so the inverted box reaches into the padding there, not the bar.
 */
function tone(level: PriceLevel | undefined, side: 'left' | 'right') {
  if (!level) return ''
  if (level.price === 'market') return 'text-muted-foreground'
  const limit = levelLimit(level, props.quote)
  const edge = side === 'right' ? '-mr-1' : '-ml-1'
  if (limit === 'up') return cn(edge, 'rounded-sm bg-limit-up px-1 text-limit-up-foreground')
  if (limit === 'down') return cn(edge, 'rounded-sm bg-limit-down px-1 text-limit-down-foreground')
  return trendClass(level.price - props.quote.prevClose)
}
const limitHint = (level: PriceLevel | undefined) => {
  const limit = levelLimit(level, props.quote)
  return limit === 'up' ? '漲停價' : limit === 'down' ? '跌停價' : undefined
}

const rows = computed(() => {
  const { bids, asks } = props.quote
  const max = Math.max(1, ...bids.map((l) => l.size), ...asks.map((l) => l.size))
  const bidWan = inWan(bids.map((l) => l.size))
  const askWan = inWan(asks.map((l) => l.size))
  return Array.from({ length: Math.max(bids.length, asks.length) }, (_, i) => ({
    bid: bids[i],
    ask: asks[i],
    bidSize: bids[i] ? formatCount(bids[i].size, bidWan) : '',
    askSize: asks[i] ? formatCount(asks[i].size, askWan) : '',
    bidWidth: `${((bids[i]?.size ?? 0) / max) * 100}%`,
    askWidth: `${((asks[i]?.size ?? 0) / max) * 100}%`,
    bidTone: tone(bids[i], 'right'),
    askTone: tone(asks[i], 'left'),
    bidHint: limitHint(bids[i]),
    askHint: limitHint(asks[i]),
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
      <span>委買 {{ formatCompact(totals.bid) }} {{ unit }}</span>
      <span>委賣 {{ formatCompact(totals.ask) }} {{ unit }}</span>
    </div>
    <div v-for="(row, i) in rows" :key="i" class="grid grid-cols-2 gap-1">
      <div class="relative flex h-6 items-center justify-between px-1.5">
        <div class="absolute inset-y-0 right-0 bg-up-soft" :style="{ width: row.bidWidth }" />
        <span class="relative text-muted-foreground">{{ row.bidSize }}</span>
        <Tooltip :text="row.bidHint">
          <span class="relative" :class="row.bidTone">{{ row.bid ? priceText(row.bid) : '' }}</span>
        </Tooltip>
      </div>
      <div class="relative flex h-6 items-center justify-between px-1.5">
        <div class="absolute inset-y-0 left-0 bg-down-soft" :style="{ width: row.askWidth }" />
        <Tooltip :text="row.askHint">
          <span class="relative" :class="row.askTone">{{ row.ask ? priceText(row.ask) : '' }}</span>
        </Tooltip>
        <span class="relative text-muted-foreground">{{ row.askSize }}</span>
      </div>
    </div>
  </div>
</template>
