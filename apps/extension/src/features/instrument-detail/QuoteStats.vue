<script setup lang="ts">
import { computed } from 'vue'

import type { QuoteExtras } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf } from '@tickside/core/domain/market'
import type { Quote } from '@tickside/core/domain/quote'
import type { IntradayFigures } from '@tickside/core/compute/quote-metrics'

import PressureBar from './PressureBar.vue'
import { quoteRows } from './quote-rows'

const props = defineProps<{
  instrumentId: InstrumentId
  quote: Quote
  extras?: QuoteExtras | null
  /** 昨量 and 今/昨量 (core `compute/quote-metrics.ts`). */
  figures?: IntradayFigures | null
  /** Taiwan stocks and indices, from daily history (core `week52Range` in `compute/technical.ts`). */
  week52?: { high: number; low: number } | null
  /** An ETF's premium over its estimated NAV (core `navPremium`), kept from the 淨值 block. */
  premium?: { value: number | null; live: boolean } | null
  /** The everyday figures only (a half zone without room for all, the expanded 走勢's summary). */
  compact?: boolean
}>()

const unit = computed(() => marketOf(props.instrumentId).volumeUnit)
const stats = computed(() => quoteRows(props, props.compact))
</script>

<template>
  <div class="@container">
    <dl class="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs @[30rem]:grid-cols-4 @[30rem]:gap-x-4">
      <div
        v-for="stat in stats"
        :key="stat.label"
        class="flex justify-between gap-2"
        :title="stat.hint"
      >
        <dt class="text-muted-foreground">{{ stat.label }}</dt>
        <dd :class="stat.tone">
          {{ stat.value
          }}<span v-if="stat.note" class="ml-1 text-2xs text-subtle-foreground">{{
            stat.note
          }}</span>
        </dd>
      </div>
    </dl>
    <PressureBar class="mt-3" :inside="extras?.inside" :outside="extras?.outside" :unit="unit" />
  </div>
</template>
