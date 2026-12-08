<script setup lang="ts">
import type { UTCTimestamp } from 'lightweight-charts'
import { computed, ref, watch } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf, sessionBounds } from '@tickside/core/domain/market'
import type { Quote } from '@tickside/core/domain/quote'
import { useCandles } from '@/queries/candles'
import IntradayChart from '@/ui/chart/IntradayChart.vue'
import { marketTimeFormat } from '@/ui/chart/time'
import {
  formatChangeOf,
  formatCompact,
  formatPercent,
  formatPriceOf,
  priceFormatterOf,
  trendClass,
} from '@/ui/format'
import Spinner from '@/ui/loading/Spinner.vue'
import { describeFailure } from '@/queries/errors'
import ErrorState from '@/ui/loading/ErrorState.vue'

/** Today's session as a line against the previous close, with a crosshair legend. */
const props = defineProps<{ instrumentId: InstrumentId; quote?: Quote }>()

const candles = useCandles(() => [props.instrumentId], '1m')
const bars = computed(() => candles.data.value?.[props.instrumentId] ?? [])
const market = computed(() => marketOf(props.instrumentId))
const priceFormatter = computed(() => priceFormatterOf(props.instrumentId))

const session = computed(() => {
  const last = bars.value.at(-1)
  const bounds = last ? sessionBounds(market.value, new Date(last.time * 1000)) : null
  return bounds && { start: bounds.start.getTime() / 1000, end: bounds.end.getTime() / 1000 }
})

// The minute under the crosshair (or the latest), against the previous close.
const hoveredTime = ref<number | null>(null)
watch(
  () => props.instrumentId,
  () => (hoveredTime.value = null),
)
const legend = computed(() => {
  const list = bars.value
  const bar =
    (hoveredTime.value !== null && list.find((b) => b.time === hoveredTime.value)) || list.at(-1)
  if (!bar) return null
  const base = props.quote?.prevClose ?? null
  const move = base === null ? null : bar.close - base
  return {
    time: marketTimeFormat(market.value.timeZone, true).timeFormatter(bar.time as UTCTimestamp),
    price: formatPriceOf(props.instrumentId, bar.close),
    tone: trendClass(move),
    // Points and percent, as in the header.
    points: base === null || move === null ? '—' : formatChangeOf(props.instrumentId, move, base),
    percent: base === null || move === null ? '—' : formatPercent(move / base),
    volume: formatCompact(bar.volume),
  }
})
</script>

<template>
  <section aria-label="分時走勢">
    <div class="flex h-6 items-center gap-x-2 overflow-hidden px-3 text-2xs whitespace-nowrap">
      <template v-if="legend">
        <span class="text-subtle-foreground">{{ legend.time }}</span>
        <span class="inline-flex gap-1">
          <span class="text-subtle-foreground">價</span>
          <span :class="legend.tone">{{ legend.price }}</span>
          <span :class="legend.tone">{{ legend.points }}</span>
          <span :class="legend.tone">{{ legend.percent }}</span>
        </span>
        <span class="inline-flex gap-1">
          <span class="text-subtle-foreground">量</span>{{ legend.volume }}
        </span>
      </template>
    </div>
    <div class="h-56">
      <IntradayChart
        v-if="bars.length > 0 && session"
        :bars="bars"
        :prev-close="quote?.prevClose ?? null"
        :start="session.start"
        :end="session.end"
        :time-zone="market.timeZone"
        :format-price="priceFormatter"
        @hover="hoveredTime = $event"
      />
      <Spinner v-else-if="candles.isFetching.value" />
      <ErrorState
        v-else-if="candles.isError.value"
        title="無法取得走勢"
        :detail="describeFailure(candles.error.value, candles.dataUpdatedAt.value)"
        @retry="candles.refetch()"
      />
      <p v-else class="flex h-full items-center justify-center text-xs text-muted-foreground">
        本盤尚無成交
      </p>
    </div>
  </section>
</template>
