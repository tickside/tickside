<script setup lang="ts">
import { computed } from 'vue'

import type { QuoteExtras } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { StockGroup } from '@tickside/core/domain/stock-groups'
import { taipeiDate } from '@tickside/core/domain/market'
import type { Quote } from '@tickside/core/domain/quote'
import { useExRights, useValuation } from '@/queries/fundamentals'

import EtfNavSection from './EtfNavSection.vue'
import CompanyCalendarSection from './fundamentals/CompanyCalendarSection.vue'
import ConceptsSection from './fundamentals/ConceptsSection.vue'
import DividendHistorySection from './fundamentals/DividendHistorySection.vue'
import EarningsSection from './fundamentals/EarningsSection.vue'
import PeRiverSection from './fundamentals/PeRiverSection.vue'
import RevenueSection from './fundamentals/RevenueSection.vue'
import type { DetailKind } from './layout'
import ValuationSection from './ValuationSection.vue'

/**
 * One sub-tab of 基本 (ids from `layout.ts`). Mounted only while it is shown, so each source is
 * fetched only when someone looks at it: the exchange's P/E table (110–150 KB) for 評價 and 概況,
 * its ex-rights table for 股利 / 配息, and one Yahoo request per company-history section.
 * A Taiwan stock has 評價 (with the P/E river), 營收, 獲利, 股利 and 公司 (its concepts, which open
 * their constituents, and the calendar); an ETF 概況 (淨值 and
 * 評價) and 配息; a US stock only 評價. The same content in a half zone and expanded: the zone
 * scrolls (owner's ruling 2026-12-09); expanded, the river is taller.
 */
const props = defineProps<{
  instrumentId: InstrumentId
  kind: DetailKind
  sub: string
  expanded: boolean
  quote?: Quote
  extras?: QuoteExtras | null
  extrasLoading: boolean
}>()
const emit = defineEmits<{ openGroup: [group: StockGroup] }>()

const taiwan = props.kind !== 'us'
const showsValuation = computed(() => props.sub === 'valuation' || props.sub === 'overview')
const valuation = useValuation(() => props.instrumentId, showsValuation)
const exRights = useExRights(
  () => props.instrumentId,
  () => props.sub === 'dividends',
)
/**
 * The fill (填息) is measured against the last trade and its day; before today's first trade the
 * close is yesterday's, and on an ex date it would read as already filled.
 */
const trade = computed(() => {
  const quote = props.quote
  if (!quote || quote.price === null || quote.time <= 0) return null
  return { price: quote.price, date: taipeiDate(new Date(quote.time)) }
})
</script>

<template>
  <div class="@container">
    <template v-if="showsValuation">
      <EtfNavSection
        v-if="sub === 'overview'"
        class="border-t-0!"
        :instrument-id="instrumentId"
        :quote="quote"
      />
      <div :class="sub === 'overview' && 'mt-3 border-t'">
        <ValuationSection
          :instrument-id="instrumentId"
          :valuation="valuation.data.value"
          :ex-rights="[]"
          :extras="extras"
          :taiwan="taiwan"
          part="valuation"
          :loading="taiwan ? valuation.isLoading.value : extrasLoading"
        />
      </div>
      <PeRiverSection
        v-if="kind === 'stock'"
        class="border-t"
        :instrument-id="instrumentId"
        :expanded="expanded"
      />
    </template>
    <RevenueSection
      v-else-if="sub === 'revenue'"
      :instrument-id="instrumentId"
      :sector="extras?.sector"
    />
    <EarningsSection v-else-if="sub === 'earnings'" :instrument-id="instrumentId" />
    <template v-else-if="sub === 'dividends'">
      <ValuationSection
        :instrument-id="instrumentId"
        :valuation="null"
        :ex-rights="exRights.data.value"
        :taiwan="true"
        part="exRights"
        :loading="exRights.isLoading.value"
      />
      <DividendHistorySection
        class="border-t"
        :instrument-id="instrumentId"
        :trade="trade"
        :etf="kind === 'etf'"
      />
    </template>
    <template v-else-if="sub === 'company'">
      <ConceptsSection :instrument-id="instrumentId" @select="emit('openGroup', $event)" />
      <CompanyCalendarSection class="mt-3 border-t" :instrument-id="instrumentId" />
    </template>
  </div>
</template>
