<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue'
import { computed, defineAsyncComponent, h } from 'vue'

import { displayLabel } from '@/domain/directory'
import type { InstrumentId } from '@/domain/instrument'
import { marketOf } from '@/domain/market'
import { change, changeRatio } from '@/domain/quote'
import { useExRights, useQuoteExtras, useValuation } from '@/queries/fundamentals'
import { useMarketPhases } from '@/queries/market-phase'
import { useQuotes } from '@/queries/quotes'
import { formatChangeOf, formatPercent, formatPriceOf, trendClass } from '@/ui/format'

import ValuationSection from './ValuationSection.vue'
import AlertsSection from './AlertsSection.vue'
import BreadthSection from './BreadthSection.vue'
import NewsSection from './NewsSection.vue'
import OrderBook from './OrderBook.vue'
import QuoteStats from './QuoteStats.vue'

// lightweight-charts (~55 KB gzip) loads after the header and stats are on screen. The
// placeholder has the panel's height so nothing below jumps when it arrives.
const ChartPanel = defineAsyncComponent({
  loader: () => import('./ChartPanel.vue'),
  loadingComponent: () => h('div', { class: 'h-[19.625rem] border-y' }),
  delay: 0,
})

const props = defineProps<{ instrumentId: InstrumentId }>()
const emit = defineEmits<{ back: []; error: [message: string] }>()

const quotes = useQuotes(() => [props.instrumentId])
const quote = computed(() => quotes.data.value[props.instrumentId])
const label = computed(() => displayLabel(props.instrumentId, quote.value?.name))
const market = computed(() => marketOf(props.instrumentId))
const phaseOf = useMarketPhases()
const extras = useQuoteExtras(() => props.instrumentId)
const valuation = useValuation(() => props.instrumentId)
const exRights = useExRights(() => props.instrumentId)
</script>

<template>
  <article>
    <header class="flex items-center gap-2 px-3 py-2">
      <button
        type="button"
        aria-label="返回"
        class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground"
        @click="emit('back')"
      >
        <ArrowLeft class="size-4" />
      </button>
      <div class="min-w-0 flex-1">
        <h1 class="truncate text-base font-semibold">{{ label.name }}</h1>
        <p class="flex gap-1.5 text-2xs whitespace-nowrap text-subtle-foreground">
          <span>{{ label.code }}</span>
          <span>{{ market.label }}</span>
          <span v-if="extras.data.value?.sector">{{ extras.data.value.sector }}</span>
          <span>{{ phaseOf(instrumentId).label }}</span>
        </p>
      </div>
      <div v-if="quote" class="shrink-0 text-right" :class="trendClass(change(quote))">
        <div class="text-xl font-semibold">{{ formatPriceOf(instrumentId, quote.price) }}</div>
        <div class="text-xs font-medium">
          {{ formatChangeOf(instrumentId, change(quote), quote.prevClose) }}
          {{ formatPercent(changeRatio(quote)) }}
        </div>
      </div>
    </header>

    <ChartPanel :instrument-id="instrumentId" :quote="quote" />

    <template v-if="quote">
      <section aria-labelledby="detail-stats">
        <h2
          id="detail-stats"
          class="flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground"
        >
          報價
        </h2>
        <QuoteStats
          class="px-3 pb-3"
          :instrument-id="instrumentId"
          :quote="quote"
          :extras="extras.data.value"
        />
      </section>
      <AlertsSection :instrument-id="instrumentId" :quote="quote" @error="emit('error', $event)" />
      <BreadthSection v-if="extras.data.value?.breadth" :breadth="extras.data.value.breadth" />
      <ValuationSection
        :instrument-id="instrumentId"
        :valuation="valuation"
        :ex-rights="exRights"
        :extras="extras.data.value"
      />
      <section
        v-if="quote.bids.length > 0 || quote.asks.length > 0"
        aria-labelledby="detail-depth"
        class="border-t"
      >
        <h2
          id="detail-depth"
          class="flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground"
        >
          最佳五檔
        </h2>
        <OrderBook class="px-3 pb-3" :instrument-id="instrumentId" :quote="quote" />
      </section>
    </template>
    <p v-if="!quote" class="px-3 py-10 text-center text-xs text-muted-foreground">
      {{ quotes.errors.value.mis || quotes.errors.value.yahoo ? '無法取得報價' : '載入中…' }}
    </p>
    <!-- After the quote, so the section starts below the fold and only loads when scrolled to. -->
    <NewsSection v-else :instrument-id="instrumentId" />
  </article>
</template>
