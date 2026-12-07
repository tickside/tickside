<script setup lang="ts">
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui'
import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { useUi } from '@/stores/ui'

import { CHIPS_SEGMENT } from './grid'
import StockBrokersSection from './StockBrokersSection.vue'
import StockDistributionHistory from './StockDistributionHistory.vue'
import StockHolderHistorySection from './StockHolderHistorySection.vue'
import StockHoldersSection from './StockHoldersSection.vue'
import StockInstitutionalSection from './StockInstitutionalSection.vue'
import StockMarginSection from './StockMarginSection.vue'

/**
 * The 籌碼 tab of a Taiwan stock or ETF, in sub-tabs (ADR 0010's split once a fourth section
 * came): 法人, 資券, 集保 and 主力. A lazy chunk; only the open sub-tab mounts, so only its source is
 * fetched. The last sub-tab is remembered per device.
 */
defineProps<{ instrumentId: InstrumentId }>()

const TABS = [
  { id: 'institutional', label: '法人' },
  { id: 'margin', label: '資券' },
  { id: 'holders', label: '集保' },
  { id: 'brokers', label: '主力' },
] as const

const ui = useUi()
const tab = computed({
  get: () => TABS.find((t) => t.id === ui.state.value.stockChipsTab)?.id ?? 'institutional',
  set: (id: string) => ui.set('stockChipsTab', id),
})
</script>

<template>
  <TabsRoot v-model="tab" class="@container pb-3">
    <TabsList class="flex h-10 items-center gap-1 px-3" aria-label="籌碼分類">
      <TabsTrigger v-for="t in TABS" :key="t.id" :value="t.id" :class="CHIPS_SEGMENT">
        {{ t.label }}
      </TabsTrigger>
    </TabsList>
    <TabsContent value="institutional">
      <StockInstitutionalSection :instrument-id="instrumentId" />
    </TabsContent>
    <TabsContent value="margin">
      <StockMarginSection :instrument-id="instrumentId" />
    </TabsContent>
    <TabsContent value="holders">
      <StockHoldersSection :instrument-id="instrumentId" />
      <StockHolderHistorySection :instrument-id="instrumentId" class="mt-3 border-t" />
      <StockDistributionHistory :instrument-id="instrumentId" class="mt-3 border-t" />
    </TabsContent>
    <TabsContent value="brokers">
      <StockBrokersSection :instrument-id="instrumentId" />
    </TabsContent>
  </TabsRoot>
</template>
