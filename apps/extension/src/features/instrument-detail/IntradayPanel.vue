<script setup lang="ts">
import type { UTCTimestamp } from 'lightweight-charts'
import { computed, ref, watch } from 'vue'

import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { withLiveQuote } from '@tickside/core/compute/live-bars'
import { intradayBarLabel } from '@tickside/core/domain/candle'
import {
  activeSession,
  crossesMidnight,
  marketOf,
  sessionBounds,
} from '@tickside/core/domain/market'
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

/**
 * Today's session as a line against the previous close, with a crosshair legend. In a half zone
 * the chart fills the zone and the legend is laid over its top-left corner (ADR 0017); expanded
 * zones give it a fixed height and its own legend row.
 */
const props = withDefaults(
  defineProps<{
    instrumentId: InstrumentId
    quote?: Quote
    /** Chart height in px, or `fill` for the height the parent gives. */
    height?: number | 'fill'
    /** The crosshair legend: its own 24 px row, or one line over the chart's top-left. */
    legendAt?: 'row' | 'overlay'
  }>(),
  { quote: undefined, height: 224, legendAt: 'row' },
)
// The overlaid legend is one 20 px line; the price line keeps clear of it.
const LEGEND_INSET = 20

const candles = useCandles(() => [props.instrumentId], '1m')
const minutes = computed(() => candles.data.value?.[props.instrumentId] ?? [])
const market = computed(() => marketOf(props.instrumentId))
const priceFormatter = computed(() => priceFormatterOf(props.instrumentId))

// From about 14:40 until the night opens at 15:00, Yahoo's futures 1-minute bars already belong
// to the coming night session and are empty, while the quote still carries the day's last trade
// (data-sources §2.1). The session that trade closed is then drawn from 5-minute bars, which span
// several days. Asked only while the minute bars are empty and the quote's trade is in a session
// that has ended: just after 15:00 the quote is already the night's while the minute bars catch up.
const closedSession = computed(() => {
  const quote = props.quote
  if (venueOf(props.instrumentId) !== 'fut' || !candles.isSuccess.value) return null
  if (minutes.value.length > 0 || quote?.price == null || !quote.time) return null
  const bounds = sessionBounds(market.value, new Date(quote.time))
  if (!bounds || bounds.end.getTime() > Date.now()) return null
  return { start: bounds.start.getTime() / 1000, end: bounds.end.getTime() / 1000 }
})
const fiveMinute = useCandles(
  () => [props.instrumentId],
  '5m',
  () => closedSession.value !== null,
)
const fetched = computed(() => {
  const span = closedSession.value
  if (!span) return minutes.value
  return (fiveMinute.data.value?.[props.instrumentId] ?? []).filter(
    (bar) => bar.time > span.start && bar.time <= span.end,
  )
})

const session = computed(() => {
  if (closedSession.value) return closedSession.value
  const last = fetched.value.at(-1)
  const bounds = last ? sessionBounds(market.value, new Date(last.time * 1000)) : null
  return bounds && { start: bounds.start.getTime() / 1000, end: bounds.end.getTime() / 1000 }
})

// Bars come every minute, the quote every 5 s: between fetches the last point follows the quote,
// so the chart and the header show one price. Not yet in the futures night session: its bars
// cross midnight and are partly realigned (compute/futures-night), not checked against live
// quotes; it keeps the one-minute refresh.
const bars = computed(() => {
  const span = session.value
  if (!span || !props.quote || closedSession.value) return fetched.value
  const current = activeSession(market.value, new Date(span.start * 1000))
  if (current && crossesMidnight(current)) return fetched.value
  return withLiveQuote(
    fetched.value,
    props.quote,
    span,
    intradayBarLabel(venueOf(props.instrumentId)),
  )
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
    // 5-minute bars (the futures gap) say so: their volumes are five minutes' worth.
    time:
      marketTimeFormat(market.value.timeZone, true).timeFormatter(bar.time as UTCTimestamp) +
      (closedSession.value ? ' · 5分' : ''),
    price: formatPriceOf(props.instrumentId, bar.close),
    tone: trendClass(move),
    // Points and percent, as in the header.
    points: base === null || move === null ? '—' : formatChangeOf(props.instrumentId, move, base),
    percent: base === null || move === null ? '—' : formatPercent(move / base),
    // A bar started from the live quote has no volume until the next fetch.
    volume: bar.volume === null ? '—' : formatCompact(bar.volume),
  }
})
</script>

<template>
  <section
    aria-label="分時走勢"
    class="relative"
    :class="height === 'fill' && 'flex h-full min-h-0 flex-col'"
  >
    <div
      class="flex items-center gap-x-2 overflow-hidden px-3 text-2xs whitespace-nowrap"
      :class="
        legendAt === 'overlay' ? 'pointer-events-none absolute inset-x-0 top-0 z-[3] h-5' : 'h-6'
      "
    >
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
    <div
      :class="height === 'fill' && 'min-h-0 flex-1'"
      :style="height === 'fill' ? undefined : { height: `${height}px` }"
    >
      <IntradayChart
        v-if="bars.length > 0 && session"
        :bars="bars"
        :prev-close="quote?.prevClose ?? null"
        :start="session.start"
        :end="session.end"
        :time-zone="market.timeZone"
        :format-price="priceFormatter"
        :top-inset="legendAt === 'overlay' ? LEGEND_INSET : undefined"
        @hover="hoveredTime = $event"
      />
      <Spinner v-else-if="candles.isFetching.value || fiveMinute.isFetching.value" />
      <ErrorState
        v-else-if="closedSession && fiveMinute.isError.value"
        title="無法取得走勢"
        :detail="describeFailure(fiveMinute.error.value, fiveMinute.dataUpdatedAt.value)"
        @retry="fiveMinute.refetch()"
      />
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
