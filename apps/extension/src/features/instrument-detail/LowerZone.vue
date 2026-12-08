<script setup lang="ts">
import { useElementSize } from '@vueuse/core'
import { computed, defineAsyncComponent, h, useTemplateRef } from 'vue'

import type { IntradayFigures } from '@tickside/core/compute/quote-metrics'
import type { QuoteExtras } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf } from '@tickside/core/domain/market'
import type { Quote } from '@tickside/core/domain/quote'
import { cn } from '@/ui/cn'
import Skeleton from '@/ui/loading/Skeleton.vue'
import Spinner from '@/ui/loading/Spinner.vue'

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
import { BOOK_PRESSURE_HEIGHT, PRICE_TABS, ZONE_COMPACT, ZONE_SCROLL } from './zone'

// The chart an expanded lower zone opens with: the upper zone (and its 走勢) is hidden then.
const IntradayPanel = defineAsyncComponent({
  loader: () => import('./IntradayPanel.vue'),
  loadingComponent: () => h('div', { class: 'h-[150px]' }, h(Spinner)),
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
  /** The zone's height in px (normal state), for the blocks that grow when it is tall. */
  height: number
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
const roomy = (height: number) => props.expanded || props.height >= height
// 22 px rows under 8 px of top padding, over 內外盤 (34 px) and 12 px of bottom; the grid has
// four columns from 30rem of its own width (the zone less its 12 px padding each side), else two.
const root = useTemplateRef<HTMLElement>('root')
const { width } = useElementSize(root)
const columns = computed(() => (width.value - 24 >= 480 ? 4 : 2))
const figuresThatFit = computed(
  () => Math.max(0, Math.floor((props.height - 48) / 22)) * columns.value,
)
const scroll = computed(() => cn(ZONE_SCROLL, !props.expanded && ZONE_COMPACT))
const heading = 'flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground'
</script>

<template>
  <div ref="root" :class="scroll">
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
        :fit="figuresThatFit"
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
          v-if="roomy(BOOK_PRESSURE_HEIGHT)"
          class="mt-3"
          :inside="extras?.inside"
          :outside="extras?.outside"
          :unit="unit"
        />
      </div>
    </section>

    <template v-else-if="tab === 'breadth'">
      <BreadthSection v-if="extras?.breadth" :breadth="extras.breadth" />
      <p v-else-if="!extrasLoading" class="px-3 py-3 text-xs text-muted-foreground">
        沒有漲跌家數資料
      </p>
      <Spinner v-else class="h-24" />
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
      <OddLotSection :instrument-id="instrumentId" :compact="!expanded" />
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
