<script setup lang="ts">
import { computed, ref } from 'vue'

import type { CandlePeriod } from '@/domain/candle'
import type { InstrumentId } from '@/domain/instrument'
import { marketOf, sessionBounds } from '@/domain/market'
import type { Quote } from '@/domain/quote'
import { useCandles } from '@/queries/candles'
import IntradayChart from '@/ui/chart/IntradayChart.vue'
import { cn } from '@/ui/cn'
import { formatPrice } from '@/ui/format'

const props = defineProps<{ instrumentId: InstrumentId; quote?: Quote }>()

const RANGES: { label: string; period: CandlePeriod }[] = [{ label: '分時', period: '1m' }]
const range = ref(RANGES[0]!)

const candles = useCandles(
  () => [props.instrumentId],
  () => range.value.period,
)
const bars = computed(() => candles.data.value?.[props.instrumentId] ?? [])
const market = computed(() => marketOf(props.instrumentId))

const session = computed(() => {
  const last = bars.value.at(-1)
  const bounds = last ? sessionBounds(market.value, new Date(last.time * 1000)) : null
  return bounds && { start: bounds.start.getTime() / 1000, end: bounds.end.getTime() / 1000 }
})
</script>

<template>
  <section class="rounded-md border bg-surface p-2">
    <nav class="mb-1 flex gap-1">
      <button
        v-for="r in RANGES"
        :key="r.period"
        type="button"
        :class="
          cn(
            'rounded px-2 py-0.5 text-xs',
            r === range
              ? 'bg-accent text-accent-foreground'
              : 'text-muted-foreground hover:bg-accent',
          )
        "
        @click="range = r"
      >
        {{ r.label }}
      </button>
    </nav>
    <div class="h-48">
      <IntradayChart
        v-if="session && bars.length > 0"
        :bars="bars"
        :prev-close="quote?.prevClose ?? null"
        :start="session.start"
        :end="session.end"
        :time-zone="market.timeZone"
        :format-price="formatPrice"
      />
      <p v-else class="flex h-full items-center justify-center text-xs text-muted-foreground">
        {{
          candles.isError.value
            ? '無法取得走勢'
            : candles.isFetching.value
              ? '載入中…'
              : '尚無走勢資料'
        }}
      </p>
    </div>
  </section>
</template>
