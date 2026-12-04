<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, defineAsyncComponent, h } from 'vue'

import { parseInstrumentId, type InstrumentId } from '@/domain/instrument'
import { activeSession, marketOf } from '@/domain/market'
import { change, changeRatio } from '@/domain/quote'
import { useMarketCalendars } from '@/queries/calendars'
import { useQuotes } from '@/queries/quotes'
import { formatChangeOf, formatPercent, formatPriceOf, trendClass } from '@/ui/format'

import OrderBook from './OrderBook.vue'
import QuoteStats from './QuoteStats.vue'

// lightweight-charts (~55 KB gzip) loads after the header and stats are on screen.
const ChartPanel = defineAsyncComponent({
  loader: () => import('./ChartPanel.vue'),
  loadingComponent: () => h('div', { class: 'h-56 rounded-md border bg-surface' }),
  delay: 0,
})

const props = defineProps<{ instrumentId: InstrumentId }>()
const emit = defineEmits<{ back: [] }>()

const quotes = useQuotes(() => [props.instrumentId])
const quote = computed(() => quotes.data.value[props.instrumentId])
const market = computed(() => marketOf(props.instrumentId))
const calendars = useMarketCalendars()
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const session = computed(
  () =>
    activeSession(market.value, now.value, { holidays: calendars.value[market.value.venue] })
      ?.name ?? '收盤',
)
</script>

<template>
  <article class="space-y-3">
    <header class="flex items-start gap-2">
      <button
        type="button"
        aria-label="返回"
        class="mt-0.5 rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
        @click="emit('back')"
      >
        <ArrowLeft class="size-4" />
      </button>
      <div class="min-w-0 flex-1">
        <h1 class="truncate text-base font-semibold">{{ quote?.name ?? instrumentId }}</h1>
        <p class="text-2xs text-subtle-foreground">
          {{ parseInstrumentId(instrumentId).code }} · {{ market.label }} · {{ session }}
        </p>
      </div>
      <div v-if="quote" class="text-right tabular-nums">
        <div class="text-xl font-semibold" :class="trendClass(change(quote))">
          {{ formatPriceOf(instrumentId, quote.price) }}
        </div>
        <div class="text-xs" :class="trendClass(change(quote))">
          {{ formatChangeOf(instrumentId, change(quote), quote.prevClose) }} ({{
            formatPercent(changeRatio(quote))
          }})
        </div>
      </div>
    </header>

    <ChartPanel :instrument-id="instrumentId" :quote="quote" />

    <template v-if="quote">
      <section class="rounded-md border bg-surface p-3">
        <QuoteStats :instrument-id="instrumentId" :quote="quote" />
      </section>
      <section
        v-if="quote.bids.length > 0 || quote.asks.length > 0"
        class="rounded-md border bg-surface p-3"
      >
        <h2 class="mb-1 text-xs font-medium text-muted-foreground">最佳五檔</h2>
        <OrderBook :instrument-id="instrumentId" :quote="quote" />
      </section>
    </template>
    <p v-else class="py-8 text-center text-xs text-muted-foreground">
      {{ quotes.errors.value.mis || quotes.errors.value.yahoo ? '無法取得報價' : '載入中…' }}
    </p>
  </article>
</template>
