<script setup lang="ts">
import type { InstrumentId } from '@tickside/core/domain/instrument'

import type { DetailKind } from '../layout'
import ChipsSummary from './ChipsSummary.vue'
import FuturesSection from './FuturesSection.vue'
import MarketInstitutionalSection from './MarketInstitutionalSection.vue'
import OptionsInstitutionalSection from './OptionsInstitutionalSection.vue'
import OptionsStructureSection from './OptionsStructureSection.vue'
import PutCallSection from './PutCallSection.vue'
import StockBrokersSection from './StockBrokersSection.vue'
import StockDistributionHistory from './StockDistributionHistory.vue'
import StockHolderHistorySection from './StockHolderHistorySection.vue'
import StockHoldersSection from './StockHoldersSection.vue'
import StockInstitutionalSection from './StockInstitutionalSection.vue'
import StockMarginSection from './StockMarginSection.vue'

/**
 * One sub-tab of 籌碼 (ids from `layout.ts`): a stock's own chips, or the market's for TAIEX, its
 * futures and TPEx. Each section fetches its own data; a stock's summary on top reads all four of
 * its sub-tabs', some five small requests they then share.
 * The same content in a half zone and expanded: the zone scrolls (owner's ruling 2026-12-09).
 */
defineProps<{ instrumentId: InstrumentId; kind: DetailKind; sub: string }>()
</script>

<template>
  <div class="@container pb-3">
    <ChipsSummary v-if="kind === 'stock' || kind === 'etf'" :instrument-id="instrumentId" />
    <StockInstitutionalSection v-if="sub === 'institutional'" :instrument-id="instrumentId" />
    <StockMarginSection v-else-if="sub === 'margin'" :instrument-id="instrumentId" />
    <template v-else-if="sub === 'holders'">
      <StockHoldersSection :instrument-id="instrumentId" />
      <StockHolderHistorySection :instrument-id="instrumentId" class="mt-3 border-t" />
      <StockDistributionHistory :instrument-id="instrumentId" class="mt-3 border-t" />
    </template>
    <StockBrokersSection v-else-if="sub === 'brokers'" :instrument-id="instrumentId" />
    <MarketInstitutionalSection
      v-else-if="sub === 'spot'"
      :market="kind === 'tpex' ? 'tpex' : 'twse'"
    />
    <FuturesSection v-else-if="sub === 'futures'" />
    <template v-else-if="sub === 'options'">
      <OptionsInstitutionalSection />
      <PutCallSection class="mt-3 border-t" />
      <OptionsStructureSection class="mt-3 border-t" />
    </template>
  </div>
</template>
