<script setup lang="ts">
import { useIntervalFn, useNow } from '@vueuse/core'
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui'
import { computed, defineAsyncComponent, h, onBeforeUnmount, ref, watch } from 'vue'

import { intradayFigures } from '@tickside/core/compute/quote-metrics'
import { week52Range } from '@tickside/core/compute/technical'
import { displayLabel } from '@tickside/core/domain/directory'
import { spreadPeersOf } from '@tickside/core/domain/futures'
import { isEtf, isIndex, venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf } from '@tickside/core/domain/market'
import { hasNewsFeed } from '@tickside/core/domain/news'
import { change, changeRatio } from '@tickside/core/domain/quote'
import { useMarketCalendars } from '@/queries/calendars'
import { hasOddLots } from '@/queries/odd-lot'
import { hasMarketChips, hasStockChips, hasTpexChips } from '@/queries/chips-scope'
import { useExRights, useQuoteExtras, useValuation } from '@/queries/fundamentals'
import { useMarketPhases } from '@/queries/market-phase'
import { describeFailure } from '@/queries/errors'
import { useQuotes } from '@/queries/quotes'
import { useDailyReferences } from '@/queries/technical'
import { useAlerts } from '@/stores/alerts'
import { useUi } from '@/stores/ui'
import { extendedView } from '@/ui/extended-hours'
import { formatChangeOf, formatPercent, formatPriceOf, trendClass } from '@/ui/format'
import ErrorState from '@/ui/loading/ErrorState.vue'
import Skeleton from '@/ui/loading/Skeleton.vue'
import Spinner from '@/ui/loading/Spinner.vue'
import PageHeader from '@/ui/page/PageHeader.vue'

import AlertsSection from './AlertsSection.vue'
import BreadthSection from './BreadthSection.vue'
import EtfNavSection from './EtfNavSection.vue'
import NewsSection from './NewsSection.vue'
import OddLotAfterHoursSection from './OddLotAfterHoursSection.vue'
import OddLotSection from './OddLotSection.vue'
import OrderBook from './OrderBook.vue'
import OrderFlowSection from './OrderFlowSection.vue'
import QuoteStats from './QuoteStats.vue'
import SpreadSection from './SpreadSection.vue'
import ValuationSection from './ValuationSection.vue'
import WatchlistMenu from './WatchlistMenu.vue'

// lightweight-charts (~55 KB gzip) loads after the header and stats are on screen.
const loading = () => h(Spinner, { class: 'h-56' })
const IntradayPanel = defineAsyncComponent({
  loader: () => import('./IntradayPanel.vue'),
  loadingComponent: () => h('div', { class: 'h-62' }, h(Spinner)),
  delay: 0,
})
const TechnicalPanel = defineAsyncComponent({
  loader: () => import('./TechnicalPanel.vue'),
  loadingComponent: loading,
  delay: 0,
})
// 籌碼: a stock's own chips, the market's for TAIEX and its futures, TPEx's totals for its index.
// Lazy like the charts.
const StockChipsPanel = defineAsyncComponent({
  loader: () => import('./chips/StockChipsPanel.vue'),
  loadingComponent: loading,
  delay: 0,
})
const MarketChipsPanel = defineAsyncComponent({
  loader: () => import('./chips/MarketChipsPanel.vue'),
  loadingComponent: loading,
  delay: 0,
})
const TpexChipsPanel = defineAsyncComponent({
  loader: () => import('./chips/MarketInstitutionalSection.vue'),
  loadingComponent: loading,
  delay: 0,
})

/**
 * One instrument, in tabs (owner ruling 2026-12-04): 走勢 (intraday, quote, depth), 技術
 * (candles and indicator panes), 基本, 籌碼, 新聞, 提醒. Tabs without content for this instrument are
 * hidden; the last tab is remembered per device. Only the open tab is mounted, so a closed tab
 * fetches nothing.
 */
const props = defineProps<{ instrumentId: InstrumentId }>()
const emit = defineEmits<{ back: []; editAlert: [alertId?: string]; allAlerts: [] }>()

const isStock = computed(() => {
  const venue = venueOf(props.instrumentId)
  return !isIndex(props.instrumentId) && (venue === 'tse' || venue === 'otc' || venue === 'us')
})
const isTaiwanStock = computed(() => isStock.value && venueOf(props.instrumentId) !== 'us')

const tabs = computed(() => [
  { id: 'intraday', label: '走勢' },
  { id: 'technical', label: '技術' },
  ...(isStock.value ? [{ id: 'fundamentals', label: '基本' }] : []),
  ...(hasStockChips(props.instrumentId) ||
  hasMarketChips(props.instrumentId) ||
  hasTpexChips(props.instrumentId)
    ? [{ id: 'chips', label: '籌碼' }]
    : []),
  ...(hasNewsFeed(props.instrumentId) ? [{ id: 'news', label: '新聞' }] : []),
  { id: 'alerts', label: '提醒' },
])
const ui = useUi()
const tab = computed({
  get: () => tabs.value.find((t) => t.id === ui.state.value.detailTab)?.id ?? 'intraday',
  set: (id: string) => ui.set('detailTab', id),
})

// A future's 價差 (in 走勢) compares it with its index and other month: they join this one
// request, so the contract is fetched once and the spread uses the same price as the header.
const quotes = useQuotes(
  () => [
    props.instrumentId,
    ...(tab.value === 'intraday' ? spreadPeersOf(props.instrumentId) : []),
  ],
  // A US security's header shows its last extended-hours trade (ADR 0016).
  { extended: true },
)
const quote = computed(() => quotes.data.value[props.instrumentId])
const label = computed(() => displayLabel(props.instrumentId, quote.value?.name))
const market = computed(() => marketOf(props.instrumentId))
const phaseOf = useMarketPhases()
const extras = useQuoteExtras(() => props.instrumentId)
const valuation = useValuation(() => props.instrumentId)
const exRights = useExRights(() => props.instrumentId)
const alerts = useAlerts()
const armedAlerts = computed(() => alerts.activeCount(props.instrumentId))

// The technical chart can take the whole height: header and tabs fold away until Esc or the
// restore button. Esc is consumed here first (this listener predates the navigation's
// end-of-dispatch check), unless a menu is open and should close instead.
const maximized = ref(false)
function onEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented) return
  if (document.querySelector('[data-dismissable-layer]')) return
  event.preventDefault()
  maximized.value = false
}
watch(maximized, (on) =>
  on
    ? window.addEventListener('keydown', onEscape)
    : window.removeEventListener('keydown', onEscape),
)
onBeforeUnmount(() => window.removeEventListener('keydown', onEscape))

// Shown only while there is no quote at all; a stale quote stays on screen instead.
const quoteError = computed(() =>
  quote.value ? null : (quotes.errors.value.mis ?? quotes.errors.value.yahoo ?? null),
)

const summary = computed(() => {
  const q = quote.value
  if (!q) return undefined
  return {
    name: `${label.value.name} ${label.value.code}`,
    price: formatPriceOf(props.instrumentId, q.price),
    change: formatPercent(changeRatio(q)),
    tone: trendClass(change(q)),
  }
})

// 昨量 and 今/昨量; whether a future is in its night session is re-checked every minute.
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const calendars = useMarketCalendars()
// The last US extended-hours trade, a line under the regular figures it never replaces.
const extended = computed(() =>
  quote.value ? extendedView(props.instrumentId, quote.value, now.value) : null,
)
const phase = computed(() =>
  phaseOf.value(props.instrumentId, { extended: extended.value !== null }),
)

const figures = computed(() =>
  extras.data.value
    ? intradayFigures(
        props.instrumentId,
        quote.value,
        extras.data.value,
        now.value,
        calendars.value[venueOf(props.instrumentId)],
      )
    : null,
)

// 52週高低 for Taiwan stocks and indices: daily history reduced to a few numbers, cached for half
// an hour (shared with nothing else, persisted like the watchlist's), only while 走勢 is open.
const hasYearRange = computed(() => {
  const venue = venueOf(props.instrumentId)
  return venue === 'tse' || venue === 'otc'
})
const daily = useDailyReferences(
  () => [props.instrumentId],
  () => hasYearRange.value && tab.value === 'intraday',
)
const week52 = computed(() => {
  const reference = daily.data.value?.[props.instrumentId]
  return reference && quote.value && hasYearRange.value
    ? week52Range(reference, quote.value, market.value.timeZone)
    : null
})
</script>

<template>
  <TabsRoot v-model="tab" as="article" class="flex min-h-full flex-col">
    <!-- Header and tabs stay in view while a tab's content scrolls. -->
    <!-- pt-2: with the search bar folded away, the header would otherwise touch the top edge. -->
    <div v-show="!maximized" class="@container/header sticky top-0 z-[2] bg-background pt-2">
      <PageHeader :title="label.name" @back="emit('back')">
        <template #subtitle>
          <span>{{ label.code }}</span>
          <span>{{ market.label }}</span>
          <span v-if="extras.data.value?.sector">{{ extras.data.value.sector }}</span>
          <span>{{ phase.label }}</span>
        </template>
        <div v-if="quote" class="shrink-0 text-right" :class="trendClass(change(quote))">
          <div class="text-xl font-semibold">{{ formatPriceOf(instrumentId, quote.price) }}</div>
          <div class="text-xs font-medium">
            {{ formatChangeOf(instrumentId, change(quote), quote.prevClose) }}
            {{ formatPercent(changeRatio(quote)) }}
          </div>
          <!-- Extended hours: 11 px and 400 against the regular 20 px and 12 px 500; only the move
               keeps a trend colour. The trade time shows only where the name is not squeezed (the hover has it). -->
          <div
            v-if="extended"
            class="flex justify-end gap-1 text-2xs whitespace-nowrap text-subtle-foreground"
            :title="extended.hint"
          >
            <span>{{ extended.session }}</span>
            <span class="hidden @[30rem]/header:inline">{{ extended.stamp }}</span>
            <span class="text-muted-foreground">{{ extended.price }}</span>
            <span :class="extended.tone">{{ extended.percent }}</span>
          </div>
        </div>
        <div v-else-if="!quotes.errors.value.mis && !quotes.errors.value.yahoo" class="space-y-1.5">
          <Skeleton class="ml-auto h-5 w-20" />
          <Skeleton class="ml-auto h-3 w-14" />
        </div>
        <WatchlistMenu :instrument-id="instrumentId" :label="label.name" />
      </PageHeader>
      <TabsList class="flex h-9 items-end gap-4 border-b px-3 text-xs" aria-label="詳情分頁">
        <TabsTrigger
          v-for="t in tabs"
          :key="t.id"
          :value="t.id"
          class="-mb-px flex h-9 items-center gap-1 border-b-2 border-transparent text-muted-foreground transition-colors hover:text-foreground data-[state=active]:border-foreground data-[state=active]:font-medium data-[state=active]:text-foreground"
        >
          {{ t.label }}
          <span
            v-if="t.id === 'alerts' && armedAlerts > 0"
            class="text-2xs text-primary"
            :aria-label="`${armedAlerts} 個監看中`"
            >{{ armedAlerts }}</span
          >
        </TabsTrigger>
      </TabsList>
    </div>

    <ErrorState
      v-if="quoteError"
      class="h-auto"
      title="無法取得報價"
      :detail="describeFailure(quoteError)"
      @retry="quotes.refetch()"
    />

    <TabsContent value="intraday" class="pb-3">
      <IntradayPanel :instrument-id="instrumentId" :quote="quote" />
      <section aria-labelledby="detail-stats" class="border-t">
        <h2
          id="detail-stats"
          class="flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground"
        >
          報價
        </h2>
        <QuoteStats
          v-if="quote"
          class="px-3"
          :instrument-id="instrumentId"
          :quote="quote"
          :extras="extras.data.value"
          :figures="figures"
          :week52="week52"
        />
        <div v-else class="grid grid-cols-2 gap-x-6 gap-y-2.5 px-3 py-0.5" aria-label="載入中">
          <div v-for="n in 8" :key="n" class="flex justify-between gap-2">
            <Skeleton class="h-3 w-8" />
            <Skeleton class="h-3 w-14" />
          </div>
        </div>
      </section>
      <!-- Mounted only while 走勢 is open and the instrument has them: each fetches its own. -->
      <EtfNavSection
        v-if="isEtf(instrumentId)"
        class="mt-3"
        :instrument-id="instrumentId"
        :quote="quote"
      />
      <SpreadSection
        v-if="venueOf(instrumentId) === 'fut'"
        class="mt-3"
        :instrument-id="instrumentId"
        :quotes="quotes.data.value"
      />
      <BreadthSection
        v-if="extras.data.value?.breadth"
        class="mt-3"
        :breadth="extras.data.value.breadth"
      />
      <OrderFlowSection
        v-if="extras.data.value?.orderFlow"
        class="mt-3"
        :instrument-id="instrumentId"
        :flow="extras.data.value.orderFlow"
        :as-of="quote?.time"
      />
      <section
        v-if="quote && (quote.bids.length > 0 || quote.asks.length > 0)"
        aria-labelledby="detail-depth"
        class="mt-3 border-t"
      >
        <h2
          id="detail-depth"
          class="flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground"
        >
          最佳五檔
        </h2>
        <OrderBook
          class="px-3"
          :instrument-id="instrumentId"
          :quote="quote"
          :unit="market.volumeUnit"
        />
      </section>
      <template v-if="hasOddLots(instrumentId)">
        <OddLotSection class="mt-3" :instrument-id="instrumentId" />
        <OddLotAfterHoursSection class="mt-3" :instrument-id="instrumentId" />
      </template>
    </TabsContent>

    <TabsContent value="technical" class="flex flex-1 flex-col">
      <TechnicalPanel
        v-model:maximized="maximized"
        :instrument-id="instrumentId"
        :summary="summary"
      />
    </TabsContent>

    <TabsContent value="fundamentals">
      <ValuationSection
        :instrument-id="instrumentId"
        :valuation="valuation.data.value"
        :ex-rights="exRights.data.value"
        :extras="extras.data.value"
        :taiwan="isTaiwanStock"
        :loading="
          isTaiwanStock
            ? valuation.isLoading.value || exRights.isLoading.value
            : extras.isLoading.value
        "
      />
    </TabsContent>

    <TabsContent value="chips">
      <StockChipsPanel v-if="hasStockChips(instrumentId)" :instrument-id="instrumentId" />
      <!-- One section, no sub-tabs; pt-2 stands in for the sub-tab row's space above it. -->
      <TpexChipsPanel v-else-if="hasTpexChips(instrumentId)" market="tpex" class="pt-2 pb-3" />
      <MarketChipsPanel v-else />
    </TabsContent>

    <TabsContent value="news">
      <NewsSection :instrument-id="instrumentId" />
    </TabsContent>

    <TabsContent value="alerts">
      <AlertsSection
        :instrument-id="instrumentId"
        :name="label.name"
        @edit="emit('editAlert', $event)"
        @all="emit('allAlerts')"
      />
    </TabsContent>
  </TabsRoot>
</template>
