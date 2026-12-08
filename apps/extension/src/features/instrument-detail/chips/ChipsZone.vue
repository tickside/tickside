<script setup lang="ts">
import type { InstrumentId } from '@tickside/core/domain/instrument'

import type { DetailKind } from '../layout'
import FuturesSection from './FuturesSection.vue'
import { CHIPS_MORE } from './grid'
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
 * futures and TPEx. Each section fetches its own data, so only the shown sub-tab costs anything.
 * `compact` is the half zone: the first table, then a row that expands the zone for the rest.
 */
defineProps<{ instrumentId: InstrumentId; kind: DetailKind; sub: string; compact: boolean }>()
const emit = defineEmits<{ expand: [] }>()

/** What the expanded zone adds, per sub-tab; sub-tabs without an entry show everything already. */
const MORE: Readonly<Record<string, string>> = {
  institutional: '放大看外資持股與每日買賣超',
  holders: '放大看大戶與分級歷史',
  brokers: '放大看分點排行',
  spot: '放大看買賣超歷史',
  futures: '放大看增減、近一年與期現價差',
  options: '放大看 Put/Call 比與未平倉結構',
}
</script>

<template>
  <div class="@container pb-3">
    <StockInstitutionalSection
      v-if="sub === 'institutional'"
      :instrument-id="instrumentId"
      :compact="compact"
    />
    <StockMarginSection v-else-if="sub === 'margin'" :instrument-id="instrumentId" />
    <template v-else-if="sub === 'holders'">
      <StockHoldersSection :instrument-id="instrumentId" />
      <template v-if="!compact">
        <StockHolderHistorySection :instrument-id="instrumentId" class="mt-3 border-t" />
        <StockDistributionHistory :instrument-id="instrumentId" class="mt-3 border-t" />
      </template>
    </template>
    <StockBrokersSection
      v-else-if="sub === 'brokers'"
      :instrument-id="instrumentId"
      :compact="compact"
    />
    <MarketInstitutionalSection
      v-else-if="sub === 'spot'"
      :market="kind === 'tpex' ? 'tpex' : 'twse'"
      :compact="compact"
    />
    <FuturesSection v-else-if="sub === 'futures'" :compact="compact" />
    <template v-else-if="sub === 'options'">
      <OptionsInstitutionalSection :compact="compact" />
      <template v-if="!compact">
        <PutCallSection class="mt-3 border-t" />
        <OptionsStructureSection class="mt-3 border-t" />
      </template>
    </template>
    <button v-if="compact && MORE[sub]" type="button" :class="CHIPS_MORE" @click="emit('expand')">
      {{ MORE[sub] }}
    </button>
  </div>
</template>
