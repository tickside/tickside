<script setup lang="ts">
import { computed, defineAsyncComponent, h } from 'vue'

import type { IntradayFigures } from '@tickside/core/compute/quote-metrics'
import type { QuoteExtras } from '@tickside/core/domain/fundamentals'
import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf } from '@tickside/core/domain/market'
import type { Quote } from '@tickside/core/domain/quote'
import { cn } from '@/ui/cn'
import Skeleton from '@/ui/loading/Skeleton.vue'
import Spinner from '@/ui/loading/Spinner.vue'
import WhenSeen from '@/ui/loading/WhenSeen.vue'

import AlertsSection from './AlertsSection.vue'
import BreadthSection from './BreadthSection.vue'
import NewsSection from './NewsSection.vue'
import OddLotAfterHoursSection from './OddLotAfterHoursSection.vue'
import OddLotSection from './OddLotSection.vue'
import OrderBook from './OrderBook.vue'
import OrderFlowSection from './OrderFlowSection.vue'
import PressureBar from './PressureBar.vue'
import QuoteBlock from './QuoteBlock.vue'
import SpreadSection from './SpreadSection.vue'
import { PRICE_TABS, ZONE_COMPACT, ZONE_SCROLL } from './zone'

// The chart an expanded lower zone opens with: the upper zone (and its 走勢) is hidden then.
const IntradayPanel = defineAsyncComponent({
  loader: () => import('./IntradayPanel.vue'),
  loadingComponent: () => h('div', { class: 'h-[150px]' }, h(Spinner)),
  delay: 0,
})

// The screener's counts (core services/market-overview) load with 漲跌家數, not with the page.
const HighLowSection = defineAsyncComponent({
  loader: () => import('./HighLowSection.vue'),
  loadingComponent: () => h(Spinner, { class: 'h-24' }),
  delay: 0,
})

const MaBreadthSection = defineAsyncComponent({
  loader: () => import('./MaBreadthSection.vue'),
  loadingComponent: () => h(Spinner, { class: 'h-80' }),
  delay: 0,
})

const VolumeProfileSection = defineAsyncComponent({
  loader: () => import('./VolumeProfileSection.vue'),
  loadingComponent: () => h(Spinner, { class: 'h-24' }),
  delay: 0,
})

/**
 * The lower zone's content for its selected tab (ids from `layout.ts`, ADR 0017): the order book,
 * live figures and the user's own things. Each block mounts only while its tab is shown. Expanded,
 * the tabs about the price open with an intraday chart, since the upper zone is hidden.
 */
const props = defineProps<{
  instrumentId: InstrumentId
  tab: string
  expanded: boolean
  name: string
  quote?: Quote
  /** The page's quotes: this contract's spread peers ride on the header's request. */
  quotes: Readonly<Partial<Record<InstrumentId, Quote>>>
  /** The page's quote request has not answered yet (the spread's peers join it). */
  quotesLoading: boolean
  extras?: QuoteExtras | null
  extrasLoading: boolean
  figures?: IntradayFigures | null
}>()
const emit = defineEmits<{ editAlert: [alertId?: string]; allAlerts: [] }>()

const unit = computed(() => marketOf(props.instrumentId).volumeUnit)
const hasBook = computed(
  () => (props.quote?.bids.length ?? 0) > 0 || (props.quote?.asks.length ?? 0) > 0,
)
const breadthVenue = computed(() => {
  const venue = venueOf(props.instrumentId)
  return venue === 'tse' || venue === 'otc' ? venue : null
})
const scroll = computed(() => cn(ZONE_SCROLL, !props.expanded && ZONE_COMPACT))
const heading = 'flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground'
</script>

<template>
  <div :class="scroll">
    <IntradayPanel
      v-if="expanded && PRICE_TABS.has(tab)"
      :instrument-id="instrumentId"
      :quote="quote"
      :height="150"
      legend-at="overlay"
    />

    <template v-if="tab === 'quote'">
      <section v-if="expanded" aria-labelledby="detail-quote" class="border-t">
        <h2 id="detail-quote" :class="heading">報價</h2>
        <QuoteBlock
          class="px-3 pb-3"
          :instrument-id="instrumentId"
          :quote="quote"
          :extras="extras"
          :figures="figures"
        />
      </section>
      <QuoteBlock
        v-else
        class="px-3 pt-2 pb-3"
        :instrument-id="instrumentId"
        :quote="quote"
        :extras="extras"
        :figures="figures"
      />
    </template>

    <section
      v-else-if="tab === 'book'"
      aria-labelledby="detail-depth"
      :class="expanded ? 'border-t' : 'pt-2'"
    >
      <!-- The tab names it in a half zone; expanded, the chart above needs a heading between. -->
      <h2 id="detail-depth" :class="expanded ? heading : 'sr-only'">最佳五檔</h2>
      <div class="px-3 pb-3">
        <OrderBook
          v-if="quote && hasBook"
          :instrument-id="instrumentId"
          :quote="quote"
          :unit="unit"
        />
        <p v-else-if="quote" class="py-2 text-xs text-muted-foreground">目前沒有委買委賣</p>
        <div v-else class="space-y-2 py-1" aria-label="載入中">
          <Skeleton v-for="n in 5" :key="n" class="h-4 w-full" />
        </div>
        <PressureBar
          class="mt-3"
          :inside="extras?.inside"
          :outside="extras?.outside"
          :unit="unit"
        />
      </div>
    </section>

    <VolumeProfileSection
      v-else-if="tab === 'volumeProfile'"
      :instrument-id="instrumentId"
      :quote="quote"
      :expanded="expanded"
    />

    <template v-else-if="tab === 'breadth'">
      <BreadthSection v-if="extras?.breadth" :breadth="extras.breadth" />
      <p v-else-if="!extrasLoading" class="px-3 py-3 text-xs text-muted-foreground">
        沒有漲跌家數資料
      </p>
      <Spinner v-else class="h-24" />
      <HighLowSection />
      <!-- Its first visit loads for minutes, and this tab is an index's default: only when seen. -->
      <WhenSeen v-if="breadthVenue" :key="breadthVenue">
        <template #placeholder>
          <section aria-labelledby="detail-ma-breadth" class="mt-3 border-t">
            <h2 id="detail-ma-breadth" :class="heading">站上均線家數</h2>
            <p class="px-3 text-2xs text-subtle-foreground">往下捲就會開始載入</p>
          </section>
        </template>
        <MaBreadthSection :index-id="instrumentId" :venue="breadthVenue" :expanded="expanded" />
      </WhenSeen>
    </template>

    <SpreadSection
      v-else-if="tab === 'spread'"
      :instrument-id="instrumentId"
      :quotes="quotes"
      :loading="quotesLoading"
    />

    <template v-else-if="tab === 'orderFlow'">
      <OrderFlowSection
        v-if="extras?.orderFlow"
        :instrument-id="instrumentId"
        :flow="extras.orderFlow"
        :as-of="quote?.time"
      />
      <p v-else-if="!extrasLoading" class="px-3 py-3 text-xs text-muted-foreground">
        沒有委買委賣資料
      </p>
      <Spinner v-else class="h-24" />
    </template>

    <template v-else-if="tab === 'oddLot'">
      <OddLotSection :instrument-id="instrumentId" />
      <OddLotAfterHoursSection class="mt-3" :instrument-id="instrumentId" />
    </template>

    <NewsSection v-else-if="tab === 'news'" :instrument-id="instrumentId" />

    <AlertsSection
      v-else-if="tab === 'alerts'"
      :instrument-id="instrumentId"
      :name="name"
      @edit="emit('editAlert', $event)"
      @all="emit('allAlerts')"
    />
  </div>
</template>
