<script setup lang="ts">
import { computed } from 'vue'

import { amplitude, limitState } from '@/compute/quote-metrics'
import { downsampleMinMax } from '@/compute/series'
import type { Candle } from '@/domain/candle'
import type { InstrumentId } from '@/domain/instrument'
import { marketOf, sessionBounds } from '@/domain/market'
import { change, changeRatio, type Quote } from '@/domain/quote'
import { cn } from '@/ui/cn'
import {
  formatCompact,
  formatMagnitude,
  formatPercent,
  formatPrice,
  formatSigned,
  trendClass,
} from '@/ui/format'
import { Sparkline } from '@/ui/sparkline'

import type { ColumnDef } from './columns'
import { usePriceFlash } from './use-price-flash'

const props = defineProps<{
  column: ColumnDef
  instrumentId: InstrumentId
  quote?: Quote
  intraday?: Candle[]
}>()

const sparkline = computed(() => {
  const bars = props.intraday
  if (props.column.id !== 'sparkline' || !bars || bars.length < 2) return null
  // Futures 1m data spans the night and day sessions: draw only the latest one, on its real
  // time scale, so a session in progress fills only part of the width.
  const bounds = sessionBounds(marketOf(props.instrumentId), new Date(bars.at(-1)!.time * 1000))
  const start = bounds ? bounds.start.getTime() / 1000 : bars[0]!.time
  const end = bounds ? bounds.end.getTime() / 1000 : bars.at(-1)!.time
  const inSession = bars.filter((bar) => bar.time >= start && bar.time <= end)
  return {
    points: downsampleMinMax(
      inSession.map((bar) => ({ t: bar.time, v: bar.close })),
      80,
    ),
    start,
    end,
  }
})

const limit = computed(() => (props.quote ? limitState(props.quote) : null))
const volumeUnit = computed(() => marketOf(props.instrumentId).volumeUnit)
const { flash, tick } = usePriceFlash(() =>
  props.column.id === 'price' ? props.quote?.price : null,
)
</script>

<template>
  <div :class="cn('shrink-0 text-right tabular-nums', column.width)">
    <template v-if="column.id === 'sparkline'">
      <div class="h-6">
        <Sparkline
          v-if="sparkline"
          :points="sparkline.points"
          :start="sparkline.start"
          :end="sparkline.end"
          :baseline="quote?.prevClose"
          :trend="quote ? change(quote) : null"
        />
      </div>
    </template>
    <span v-else-if="!quote" class="text-subtle-foreground">—</span>
    <span
      v-else-if="column.id === 'price'"
      :key="tick"
      :class="
        cn(
          'rounded-sm px-1 text-sm font-medium',
          flash === 'up' && 'animate-flash-up',
          flash === 'down' && 'animate-flash-down',
          limit === 'limit-up' && 'bg-limit-up text-limit-up-foreground',
          limit === 'limit-down' && 'bg-limit-down text-limit-down-foreground',
        )
      "
    >
      {{ formatPrice(quote.price) }}
    </span>
    <div v-else-if="column.id === 'change'" class="text-xs" :class="trendClass(change(quote))">
      <div>{{ formatSigned(change(quote)) }}</div>
      <div>{{ formatPercent(changeRatio(quote)) }}</div>
    </div>
    <span v-else-if="column.id === 'volume'" class="text-xs"
      >{{ formatCompact(quote.volume)
      }}<span class="ml-0.5 text-2xs text-subtle-foreground">{{ volumeUnit }}</span></span
    >
    <span v-else-if="column.id === 'open'" class="text-xs">{{ formatPrice(quote.open) }}</span>
    <span v-else-if="column.id === 'high'" class="text-xs">{{ formatPrice(quote.high) }}</span>
    <span v-else-if="column.id === 'low'" class="text-xs">{{ formatPrice(quote.low) }}</span>
    <span v-else-if="column.id === 'prevClose'" class="text-xs">{{
      formatPrice(quote.prevClose)
    }}</span>
    <span v-else-if="column.id === 'amplitude'" class="text-xs">{{
      formatMagnitude(amplitude(quote))
    }}</span>
  </div>
</template>
