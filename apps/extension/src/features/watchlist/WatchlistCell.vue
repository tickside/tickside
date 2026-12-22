<script setup lang="ts">
import { computed } from 'vue'

import { amplitude, limitState } from '@tickside/core/compute/quote-metrics'
import { downsampleMinMax } from '@tickside/core/compute/series'
import type { TechnicalSnapshot } from '@tickside/core/compute/technical'
import type { Candle } from '@tickside/core/domain/candle'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf, sessionBounds } from '@tickside/core/domain/market'
import { change, changeRatio, type Quote } from '@tickside/core/domain/quote'
import type { IntradayFigures } from '@tickside/core/compute/quote-metrics'
import { cn } from '@/ui/cn'
import Skeleton from '@/ui/loading/Skeleton.vue'
import {
  formatChangeOf,
  formatCompact,
  formatMagnitude,
  formatPercent,
  formatPriceOf,
  trendClass,
} from '@/ui/format'
import { Sparkline } from '@/ui/sparkline'
import Tooltip from '@/ui/tooltip/Tooltip'

import type { ColumnDef } from './columns'
import { usePriceFlash } from './use-price-flash'

const props = defineProps<{
  column: ColumnDef
  instrumentId: InstrumentId
  quote?: Quote
  intraday?: Candle[]
  technical?: TechnicalSnapshot
  figures?: IntradayFigures
  /** The 盤中 statistics' first request is in flight. */
  figuresLoading?: boolean
  /** No quote yet because the first request is in flight (rather than failed). */
  loading?: boolean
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

const needsFigures = computed(() => props.column.needs.includes('extras'))
const wholePercent = (ratio: number | null | undefined) =>
  ratio == null ? '—' : `${Math.round(ratio * 100)}%`
/** Colour by the whole percent shown, so a share that reads 50% stays uncoloured. */
const outsideTone = (share: number | null | undefined) =>
  share == null ? null : Math.round(share * 100) - 50

const limit = computed(() => (props.quote ? limitState(props.quote) : null))
const volumeUnit = computed(() => marketOf(props.instrumentId).volumeUnit)
const { flash, tick } = usePriceFlash(() =>
  props.column.id === 'price' ? props.quote?.price : null,
)
</script>

<template>
  <div :class="cn('shrink-0 text-right', column.width)">
    <template v-if="column.id === 'sparkline'">
      <div class="h-7">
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
    <Skeleton
      v-else-if="(!quote && loading) || (needsFigures && !figures && figuresLoading)"
      class="ml-auto h-3.5 w-10"
    />
    <span v-else-if="!quote" class="text-subtle-foreground">—</span>
    <span
      v-else-if="column.id === 'price'"
      :key="tick"
      :class="
        cn(
          '-mr-1 rounded-sm px-1 text-base font-semibold',
          flash === 'up' && 'animate-flash-up',
          flash === 'down' && 'animate-flash-down',
          limit === 'limit-up' && 'bg-limit-up text-limit-up-foreground',
          limit === 'limit-down' && 'bg-limit-down text-limit-down-foreground',
        )
      "
    >
      {{ formatPriceOf(instrumentId, quote.price) }}
    </span>
    <div v-else-if="column.id === 'change'" :class="trendClass(change(quote))">
      <div class="text-xs font-medium">{{ formatPercent(changeRatio(quote)) }}</div>
      <div class="text-2xs">{{ formatChangeOf(instrumentId, change(quote), quote.prevClose) }}</div>
    </div>
    <span v-else-if="column.id === 'volume'" class="text-xs"
      >{{ formatCompact(quote.volume)
      }}<span class="ml-0.5 text-2xs text-subtle-foreground">{{ volumeUnit }}</span></span
    >
    <span v-else-if="column.id === 'open'" class="text-xs">{{
      formatPriceOf(instrumentId, quote.open)
    }}</span>
    <span v-else-if="column.id === 'high'" class="text-xs">{{
      formatPriceOf(instrumentId, quote.high)
    }}</span>
    <span v-else-if="column.id === 'low'" class="text-xs">{{
      formatPriceOf(instrumentId, quote.low)
    }}</span>
    <span v-else-if="column.id === 'prevClose'" class="text-xs">{{
      formatPriceOf(instrumentId, quote.prevClose)
    }}</span>
    <span v-else-if="column.id === 'amplitude'" class="text-xs">{{
      formatMagnitude(amplitude(quote))
    }}</span>
    <span
      v-else-if="column.id === 'ma20Gap'"
      class="text-xs"
      :class="trendClass(technical?.ma20Gap)"
      >{{ formatPercent(technical?.ma20Gap) }}</span
    >
    <span
      v-else-if="column.id === 'return5d'"
      class="text-xs"
      :class="trendClass(technical?.return5d)"
      >{{ formatPercent(technical?.return5d) }}</span
    >
    <span
      v-else-if="column.id === 'avgPrice'"
      class="text-xs"
      :class="figures?.avgPrice == null && 'text-subtle-foreground'"
      >{{ formatPriceOf(instrumentId, figures?.avgPrice) }}</span
    >
    <!-- 外盤 above half reads as buyers pressing (DESIGN.md: 內外盤 take the trend colours). -->
    <span
      v-else-if="column.id === 'outsideShare'"
      class="text-xs"
      :class="trendClass(outsideTone(figures?.outsideShare))"
      >{{ wholePercent(figures?.outsideShare) }}</span
    >
    <Tooltip
      v-else-if="column.id === 'prevVolume'"
      :text="figures?.futuresNight ? '最近一個日盤的成交量（夜盤屬於下一個交易日）' : undefined"
    >
      <span class="text-xs" :class="figures?.prevVolume == null && 'text-subtle-foreground'"
        >{{ formatCompact(figures?.prevVolume)
        }}<span v-if="figures?.prevVolume != null" class="ml-0.5 text-2xs text-subtle-foreground">{{
          volumeUnit
        }}</span></span
      >
    </Tooltip>
    <Tooltip
      v-else-if="column.id === 'volumeRatio'"
      :text="figures?.futuresNight ? '夜盤只算夜盤的量，不和日盤的昨量比' : undefined"
    >
      <span class="text-xs" :class="figures?.volumeRatio == null && 'text-subtle-foreground'">{{
        wholePercent(figures?.volumeRatio)
      }}</span>
    </Tooltip>
    <span v-else-if="column.id === 'range52w'" class="text-xs">{{
      technical?.range52w == null ? '—' : `${Math.round(technical.range52w * 100)}%`
    }}</span>
  </div>
</template>
