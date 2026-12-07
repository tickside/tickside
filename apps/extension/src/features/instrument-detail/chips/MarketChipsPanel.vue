<script setup lang="ts">
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui'
import { computed } from 'vue'

import { useUi } from '@/stores/ui'

import FuturesSection from './FuturesSection.vue'
import { CHIPS_SEGMENT } from './grid'
import MarketInstitutionalSection from './MarketInstitutionalSection.vue'
import OptionsInstitutionalSection from './OptionsInstitutionalSection.vue'
import OptionsStructureSection from './OptionsStructureSection.vue'
import PutCallSection from './PutCallSection.vue'

/**
 * The 籌碼 tab of TAIEX and TAIEX futures, in sub-tabs: 現貨 (institutional trading on TWSE),
 * 期貨 (institutional TX positions with a year of history, and the live basis) and 選擇權
 * (institutional TXO lean, put/call, open interest by expiry). A lazy chunk; only the open
 * sub-tab mounts, so the ~600 KB options report is fetched only on 選擇權.
 */
const TABS = [
  { id: 'spot', label: '現貨' },
  { id: 'futures', label: '期貨' },
  { id: 'options', label: '選擇權' },
] as const

const ui = useUi()
const tab = computed({
  get: () => TABS.find((t) => t.id === ui.state.value.marketChipsTab)?.id ?? 'spot',
  set: (id: string) => ui.set('marketChipsTab', id),
})
</script>

<template>
  <TabsRoot v-model="tab" class="@container pb-3">
    <TabsList class="flex h-10 items-center gap-1 px-3" aria-label="籌碼分類">
      <TabsTrigger v-for="t in TABS" :key="t.id" :value="t.id" :class="CHIPS_SEGMENT">
        {{ t.label }}
      </TabsTrigger>
    </TabsList>
    <TabsContent value="spot">
      <MarketInstitutionalSection market="twse" />
    </TabsContent>
    <TabsContent value="futures">
      <FuturesSection />
    </TabsContent>
    <TabsContent value="options">
      <OptionsInstitutionalSection />
      <PutCallSection class="mt-3 border-t" />
      <OptionsStructureSection class="mt-3 border-t" />
    </TabsContent>
  </TabsRoot>
</template>
