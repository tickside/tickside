<script setup lang="ts">
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui'
import { defineAsyncComponent, h } from 'vue'

import type { IntradayFigures } from '@tickside/core/compute/quote-metrics'
import type { QuoteExtras } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'
import type { StockGroup } from '@tickside/core/domain/stock-groups'
import { cn } from '@/ui/cn'
import Spinner from '@/ui/loading/Spinner.vue'

import { CHIPS_SEGMENT } from './chips/grid'
import type { DetailKind, SubTabDef } from './layout'
import QuoteBlock from './QuoteBlock.vue'
import { ZONE_COMPACT, ZONE_SCROLL } from './zone'

// Charts (lightweight-charts, ~55 KB gzip) and the 籌碼 sections load when their tab is shown.
const loading = () => h(Spinner, { class: 'h-full min-h-24' })
const IntradayPanel = defineAsyncComponent({
  loader: () => import('./IntradayPanel.vue'),
  loadingComponent: loading,
  delay: 0,
})
const TechnicalPanel = defineAsyncComponent({
  loader: () => import('./TechnicalPanel.vue'),
  loadingComponent: loading,
  delay: 0,
})
const ChipsZone = defineAsyncComponent({
  loader: () => import('./chips/ChipsZone.vue'),
  loadingComponent: loading,
  delay: 0,
})
const TradeSnapshotsPanel = defineAsyncComponent({
  loader: () => import('./TradeSnapshotsPanel.vue'),
  loadingComponent: loading,
  delay: 0,
})
const FundamentalsZone = defineAsyncComponent({
  loader: () => import('./FundamentalsZone.vue'),
  loadingComponent: loading,
  delay: 0,
})

/**
 * The upper zone's content for its selected tab (ids from `layout.ts`, ADR 0017): charts and
 * analysis. Normal is the half zone; expanded takes the lower zone's height too and changes what
 * it shows (the 走勢 adds the quote figures, the technical chart its indicator panes, 籌碼 its
 * history). The sub-tab row stays put while the content under it scrolls.
 */
const props = defineProps<{
  instrumentId: InstrumentId
  kind: DetailKind
  tab: string
  subs: readonly SubTabDef[]
  sub?: string
  expanded: boolean
  quote?: Quote
  extras?: QuoteExtras | null
  extrasLoading: boolean
  figures?: IntradayFigures | null
  summary?: { name: string; price: string; change: string; tone: string }
  /** The chart pattern picked on 技術, or come for. */
  pattern?: string
}>()
const emit = defineEmits<{
  'update:sub': [sub: string]
  openGroup: [group: StockGroup]
  openInstrument: [id: InstrumentId]
  pickPattern: [id?: string]
  /** To 選股, which has been asked for something. */
  screen: []
}>()
const fullscreen = defineModel<boolean>('fullscreen', { default: false })

const subLabel = (tab: string) => (tab === 'chips' ? '籌碼分類' : '基本分類')
const scroll = () => cn(ZONE_SCROLL, !props.expanded && ZONE_COMPACT)
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <template v-if="tab === 'intraday'">
      <div v-if="expanded" :class="scroll()">
        <IntradayPanel :instrument-id="instrumentId" :quote="quote" :height="240" />
        <section aria-labelledby="detail-upper-quote" class="border-t">
          <h2
            id="detail-upper-quote"
            class="flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground"
          >
            報價
          </h2>
          <QuoteBlock
            class="px-3 pb-3"
            :instrument-id="instrumentId"
            :quote="quote"
            :extras="extras"
            :figures="figures"
          />
        </section>
      </div>
      <IntradayPanel
        v-else
        :instrument-id="instrumentId"
        :quote="quote"
        height="fill"
        legend-at="overlay"
      />
    </template>

    <div v-else-if="tab === 'trades'" :class="scroll()">
      <TradeSnapshotsPanel :instrument-id="instrumentId" :quote="quote" :expanded="expanded" />
    </div>

    <TechnicalPanel
      v-else-if="tab === 'technical'"
      v-model:fullscreen="fullscreen"
      :instrument-id="instrumentId"
      :summary="summary"
      :preview="!expanded && !fullscreen"
      :quote="quote"
      :pattern="pattern"
      @pick-pattern="emit('pickPattern', $event)"
      @screen="emit('screen')"
    />

    <TabsRoot
      v-else
      :model-value="sub"
      class="flex min-h-0 flex-1 flex-col"
      @update:model-value="emit('update:sub', String($event))"
    >
      <TabsList
        v-if="subs.length > 1"
        class="flex h-8 shrink-0 items-center gap-1 px-3"
        :aria-label="subLabel(tab)"
      >
        <TabsTrigger v-for="s in subs" :key="s.id" :value="s.id" :class="CHIPS_SEGMENT">
          {{ s.label }}
        </TabsTrigger>
      </TabsList>
      <component
        :is="subs.length > 1 ? TabsContent : 'div'"
        v-if="sub"
        :value="sub"
        :class="scroll()"
      >
        <ChipsZone v-if="tab === 'chips'" :instrument-id="instrumentId" :kind="kind" :sub="sub" />
        <FundamentalsZone
          v-else
          :instrument-id="instrumentId"
          :kind="kind"
          :sub="sub"
          :expanded="expanded"
          :quote="quote"
          :extras="extras"
          :extras-loading="extrasLoading"
          @open-group="emit('openGroup', $event)"
          @open-instrument="emit('openInstrument', $event)"
        />
      </component>
    </TabsRoot>
  </div>
</template>
