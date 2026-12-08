<script setup lang="ts">
import type { QuoteExtras } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'
import { useExRights, useValuation } from '@/queries/fundamentals'

import EtfNavSection from './EtfNavSection.vue'
import type { DetailKind } from './layout'
import ValuationSection from './ValuationSection.vue'

/**
 * One sub-tab of 基本 (ids from `layout.ts`). Mounted only while it is shown, so the exchange's
 * P/E and ex-rights tables (110–150 KB each) are fetched only when someone looks at them.
 * A stock or US security has 評價; an ETF splits 概況 (淨值 and 評價) from 配息 (除權息).
 */
const props = defineProps<{
  instrumentId: InstrumentId
  kind: DetailKind
  sub: string
  quote?: Quote
  extras?: QuoteExtras | null
  extrasLoading: boolean
}>()

const taiwan = props.kind !== 'us'
// Each table only where it is shown: 〔概況〕 has the P/E figures, 〔配息〕 the ex-rights dates.
const valuation = useValuation(
  () => props.instrumentId,
  () => props.sub !== 'dividends',
)
const exRights = useExRights(
  () => props.instrumentId,
  () => props.sub !== 'overview',
)
</script>

<template>
  <div class="@container">
    <EtfNavSection
      v-if="sub === 'overview'"
      class="border-t-0!"
      :instrument-id="instrumentId"
      :quote="quote"
    />
    <!-- ValuationSection renders two sections (a fragment), so the rule goes on a wrapper. -->
    <div :class="sub === 'overview' && 'mt-3 border-t'">
      <ValuationSection
        :instrument-id="instrumentId"
        :valuation="valuation.data.value"
        :ex-rights="exRights.data.value"
        :extras="extras"
        :taiwan="taiwan"
        :part="sub === 'overview' ? 'valuation' : sub === 'dividends' ? 'exRights' : 'all'"
        :loading="taiwan ? valuation.isLoading.value || exRights.isLoading.value : extrasLoading"
      />
    </div>
  </div>
</template>
