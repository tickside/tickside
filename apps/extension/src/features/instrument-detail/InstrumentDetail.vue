<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'
import { useElementSize, useEventListener, useIntervalFn, useNow } from '@vueuse/core'
import { TabsContent, TabsRoot } from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'

import { intradayFigures } from '@tickside/core/compute/quote-metrics'
import { displayLabel } from '@tickside/core/domain/directory'
import { spreadPeersOf } from '@tickside/core/domain/futures'
import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf } from '@tickside/core/domain/market'
import { change, changeRatio } from '@tickside/core/domain/quote'
import type { StockGroup } from '@tickside/core/domain/stock-groups'
import { useMarketCalendars } from '@/queries/calendars'
import { describeFailure } from '@/queries/errors'
import { useQuoteExtras } from '@/queries/fundamentals'
import { useKnownNames } from '@/queries/known-names'
import { useMarketPhases } from '@/queries/market-phase'
import { useQuotes } from '@/queries/quotes'
import { useTradingFlags } from '@/queries/trading-notices'
import { canOfferHint, recordVisit, REPEATS_FOR_HINT } from '@/domain/onboarding'
import { useAlerts } from '@/stores/alerts'
import { useOnboarding } from '@/stores/onboarding'
import { usePinned } from '@/stores/pinned'
import { useSettings } from '@/stores/settings'
import { useUi } from '@/stores/ui'
import { extendedView } from '@/ui/extended-hours'
import {
  exchangeOf,
  flagsView,
  joinNotes,
  unknownMarkets,
  unknownNote,
  unreadNote,
} from '@/features/watchlist/trading-flags'
import { FlagTag } from '@/ui/flag-tag'
import { formatChangeOf, formatPercent, formatPriceOf, trendClass } from '@/ui/format'
import ErrorState from '@/ui/loading/ErrorState.vue'
import Skeleton from '@/ui/loading/Skeleton.vue'
import { restoreScroll, usePageState } from '@/ui/page/page-memory'
import PageHeader from '@/ui/page/PageHeader.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import { detailKeyAction, type DetailKeyState } from './keys'
import {
  detailKindOf,
  remember,
  resolveLayout,
  zoneHeights,
  type MemoryChange,
  type Zone,
} from './layout'
import type { FeatureTarget } from '@/features/stock-features/shown'
import LowerZone from './LowerZone.vue'
import PinButton from './PinButton.vue'
import StockTags from './StockTags.vue'
import UpperZone from './UpperZone.vue'
import WatchlistMenu from './WatchlistMenu.vue'
import ZoneTabRow from './ZoneTabRow.vue'

/**
 * One instrument in two zones (ADR 0017): under the header, an upper row of tabs over charts and
 * analysis and a lower row over the order book, live figures and the user's own things. Which
 * tabs an instrument has comes from `layout.ts` by its kind; which components a tab shows is
 * decided in `UpperZone` / `LowerZone`. Only the shown tabs are mounted, so the others fetch
 * nothing. Either zone can be expanded over the other; the technical chart can also go full
 * screen (header and tab rows folded away). The tabs are remembered per kind, per device.
 */
const props = defineProps<{
  instrumentId: InstrumentId
  /** The upper tab to open on for this visit, instead of the one last used. */
  startTab?: string
  /** The chart pattern to draw on 技術: the one 選股 found, or picked here since. */
  pattern?: string
}>()
const emit = defineEmits<{
  back: []
  /** Another tab was picked: coming back to this page is to be that one's. */
  leaveStartTab: []
  editAlert: [alertId?: string]
  allAlerts: []
  openGroup: [group: StockGroup]
  openInstrument: [id: InstrumentId]
  /** Coming back to this page is to have the same one drawn; none: whichever is first. */
  pickPattern: [id?: string]
  screen: []
}>()

const ui = useUi()
const kind = computed(() => detailKindOf(props.instrumentId))
const layout = computed(() =>
  resolveLayout(props.instrumentId, ui.state.value.detailLayout?.[kind.value] ?? null),
)

const save = (update: MemoryChange) =>
  ui.set('detailLayout', remember(ui.state.value.detailLayout, kind.value, update))
const started = ref(props.startTab)
const upperTab = computed({
  get: () => layout.value.upper.find(({ id }) => id === started.value)?.id ?? layout.value.upperTab,
  set: (tab: string) => {
    if (started.value) emit('leaveStartTab')
    started.value = undefined
    save({ zone: 'upper', tab })
  },
})
const lowerTab = computed({
  get: () => layout.value.lowerTab,
  set: (tab: string) => save({ zone: 'lower', tab }),
})
const upperSubs = computed(() => layout.value.subsOf(upperTab.value))
const upperSub = computed({
  get: () => layout.value.subOf(upperTab.value),
  set: (sub: string | undefined) => {
    if (sub) save({ sub, of: upperTab.value })
  },
})

/** From a tag under the header to what it comes from. */
function showFeature(target: FeatureTarget) {
  const tab = target === 'candles' ? 'technical' : target === 'revenue' ? 'fundamentals' : 'chips'
  if (target !== 'candles') save({ sub: target, of: tab })
  // Features are of daily bars: five-minute ones would not show them.
  else ui.set('chartPeriod', 'd')
  upperTab.value = tab
  if (expanded.value === 'lower') expanded.value = null
}

// Expanding is not remembered: a page always opens with both zones, unless it is come back to.
const expanded = usePageState<Zone | null>('expanded', null)
const fullscreen = ref(false)
// So is how far down the upper zone was: its lists (an ETF's constituents) lead to other stocks.
const upperPlace = usePageState<{ of: string; top: number } | null>('upperPlace', null)
const upperShown = () => `${upperTab.value}:${upperSub.value ?? ''}`
const upperScroller = () =>
  page.value?.querySelector<HTMLElement>('[data-zone-content="upper"] .scroll-y')
let stopScroll = () => false
onMounted(() => {
  const place = upperPlace.value
  if (place && place.top > 0 && place.of === upperShown())
    stopScroll = restoreScroll(upperScroller, () => place.top)
})
onBeforeUnmount(() => {
  // Left again before its content was back: the place stays what it was.
  if (!stopScroll()) upperPlace.value = { of: upperShown(), top: upperScroller()?.scrollTop ?? 0 }
})
const toggle = (zone: Zone) => (expanded.value = expanded.value === zone ? null : zone)

// Expanding unmounts the other zone: when the focus went with it, it lands on the selected tab
// of the zone that changed, not on the page's body.
const upperRow = useTemplateRef<InstanceType<typeof ZoneTabRow>>('upperRow')
const lowerRow = useTemplateRef<InstanceType<typeof ZoneTabRow>>('lowerRow')
watch(expanded, (now, before) =>
  nextTick(() => {
    const active = document.activeElement
    if (active && active !== document.body && page.value?.contains(active)) return
    const zone = now ?? before
    ;(zone === 'lower' ? lowerRow : upperRow).value?.focusSelected()
  }),
)

// Onboarding hints (ADR 0023). 釘選: the third visit to an instrument not on the strip, unless
// the user has already arranged the strip. Zoom: the user scrolling inside a zone means it is
// short of room; zooming once makes that hint pointless. Nothing is counted once a hint is out.
const onboarding = useOnboarding()
const settings = useSettings()
const pinned = usePinned()
onMounted(() => {
  const id = props.instrumentId
  void Promise.all([ui.ready, settings.ready, onboarding.ready]).then(() => {
    if (settings.settings.value?.pinned != null) return onboarding.retire('pin')
    if (!canOfferHint(onboarding.state.value, 'pin')) return
    const visits = recordVisit(ui.state.value.detailVisits, id)
    ui.set('detailVisits', visits)
    if ((visits[id] ?? 0) >= REPEATS_FOR_HINT && !pinned.has(id)) onboarding.offer('pin', 'pin')
  })
})
watch(expanded, (zone) => zone && onboarding.retire('zone-expand'))
/** How far down a zone's content has to be scrolled to count as wanting more room. */
const ZONE_SCROLL_CUE = 48
/** A scroll this soon after the user's wheel, touch, press or key is theirs (a list centring itself is not). */
const INPUT_WINDOW_MS = 1000
let lastInputAt = 0
const onZoneInput = () => (lastInputAt = Date.now())
let zoneHintAsked = false
function onZoneScroll(zone: Zone, event: Event) {
  if (zoneHintAsked || expanded.value || fullscreen.value) return
  if (Date.now() - lastInputAt > INPUT_WINDOW_MS) return
  const target = event.target
  if (!(target instanceof HTMLElement) || target.scrollTop < ZONE_SCROLL_CUE) return
  zoneHintAsked = true
  onboarding.offer('zone-expand', `zone-${zone}`)
}

// A future's 價差 compares it with its index and other month: while that tab is shown they join
// this one request, so the contract is fetched once and the spread uses the header's price.
const spreadShown = computed(
  () => lowerTab.value === 'spread' && expanded.value !== 'upper' && !fullscreen.value,
)
const quotes = useQuotes(
  () => [props.instrumentId, ...(spreadShown.value ? spreadPeersOf(props.instrumentId) : [])],
  // A US security's header shows its last extended-hours trade (ADR 0016).
  { extended: true },
)
const quote = computed(() => quotes.data.value[props.instrumentId])
// Until the quote arrives, the name comes from what is on hand: the last quotes, else (a Taiwan
// stock) the securities list. Futures and indices know theirs; the list has no US stocks.
const known = useKnownNames(
  () => !quote.value?.name && ['tse', 'otc'].includes(venueOf(props.instrumentId)),
)
const label = computed(() =>
  displayLabel(props.instrumentId, quote.value?.name ?? known.nameOf(props.instrumentId)),
)
const market = computed(() => marketOf(props.instrumentId))
const phaseOf = useMarketPhases()
const extras = useQuoteExtras(() => props.instrumentId)
const alerts = useAlerts()
const armedAlerts = computed(() => alerts.activeCount(props.instrumentId))

// Shown only while there is no quote at all; a stale quote stays on screen instead.
const quoteError = computed(() =>
  quote.value ? null : (quotes.errors.value.tw ?? quotes.errors.value.other ?? null),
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

// 注意、處置 (fetched only for a Taiwan security): tags in the subtitle that open the details
// under the header, so the period, the matching interval and the reasons are one click away.
const trading = useTradingFlags(() => [props.instrumentId])
const flags = computed(() =>
  flagsView(trading.flagsOf.value(props.instrumentId), calendars.value.tse),
)
const flagsUnknown = computed(() =>
  joinNotes(
    unknownNote(
      unknownMarkets([props.instrumentId], trading.unavailable.value, trading.isError.value),
      unknownMarkets([props.instrumentId], trading.warningsUnavailable.value, false),
    ),
    unreadNote([props.instrumentId], trading.unread.value),
  ),
)
const flagsOpen = ref(false)
watch(
  () => props.instrumentId,
  () => (flagsOpen.value = false),
)

// The split depends on the page's height only (`zoneHeights`), so switching tabs never moves it.
// The header is measured: a US security's extended-hours line makes it taller.
const page = useTemplateRef<HTMLElement>('page')
const head = useTemplateRef<HTMLElement>('head')
const { height: pageHeight } = useElementSize(page, undefined, { box: 'border-box' })
const { height: headHeight } = useElementSize(head, undefined, { box: 'border-box' })
const UPPER_TABS = 36
const LOWER_TABS = 37
const heights = computed(() =>
  zoneHeights(Math.max(0, pageHeight.value - headHeight.value - UPPER_TABS - LOWER_TABS)),
)

// Keyboard (ADR 0017): 1–9 / Shift+1–9 pick a tab in the upper / lower row, [ ] step the upper
// zone's sub-tabs (or the chart's periods), Z / Shift+Z expand, Esc folds back one step.
const keyState = computed<DetailKeyState>(() => ({
  upper: layout.value.upper.map((tab) => tab.id),
  lower: layout.value.lower.map((tab) => tab.id),
  upperTab: upperTab.value,
  subs: upperSubs.value.map((sub) => sub.id),
  sub: upperSub.value,
  period: ui.state.value.chartPeriod,
  expanded: expanded.value,
  fullscreen: fullscreen.value,
}))
useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if (event.defaultPrevented) return
  const target = event.target
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  )
    return
  // A menu or dialog is open: its keys are its own, and it closes on Esc first.
  if (document.querySelector('[data-dismissable-layer]')) return
  const action = detailKeyAction(event, keyState.value)
  if (!action) return
  event.preventDefault()
  if (action.fullscreen !== undefined) fullscreen.value = action.fullscreen
  if (action.expanded !== undefined) expanded.value = action.expanded
  if (action.upperTab) upperTab.value = action.upperTab
  if (action.lowerTab) lowerTab.value = action.lowerTab
  if (action.sub) upperSub.value = action.sub
  if (action.period) ui.set('chartPeriod', action.period)
})
</script>

<template>
  <article ref="page" class="flex h-full min-h-0 flex-col overflow-hidden">
    <!-- pt-2: with the search bar folded away, the header would otherwise touch the top edge. -->
    <div v-show="!fullscreen" ref="head" class="@container/header shrink-0 bg-background pt-2">
      <PageHeader :title="label.name" @back="emit('back')">
        <template #marks>
          <Tooltip v-if="flags" :text="`${flags.hint}\n${flagsOpen ? '點一下收起' : '點一下展開'}`">
            <button
              type="button"
              class="relative -mx-1 flex shrink-0 items-center gap-1 rounded-sm px-1 before:absolute before:inset-x-0 before:-inset-y-[5px] before:content-[''] hover:bg-accent"
              :class="flagsOpen && 'bg-accent'"
              :aria-expanded="flagsOpen"
              aria-controls="trading-flags"
              @click="flagsOpen = !flagsOpen"
            >
              <!-- A narrow header shows the first tag only (a disposition outranks attention) and
                 a count of the rest; screen readers, the hover and the details have them all.
                 The ::before stretches the hit area to 24 px without making the row taller. -->
              <span
                v-for="(tag, index) in flags.tags"
                :key="tag.kind"
                :class="
                  index > 0 ? 'sr-only @[22rem]/header:not-sr-only @[22rem]/header:flex' : 'flex'
                "
              >
                <FlagTag :tag="tag" />
              </span>
              <span
                v-if="flags.tags.length > 1"
                class="text-2xs text-subtle-foreground @[22rem]/header:hidden"
                aria-hidden="true"
                >+{{ flags.tags.length - 1 }}</span
              >
            </button>
          </Tooltip>
          <!-- Beside the tags too: a 注意累計 list can fail while the market's other lists
               arrived. -->
          <Tooltip v-if="flagsUnknown" :text="flagsUnknown">
            <span class="flex shrink-0 items-center" role="img" :aria-label="flagsUnknown">
              <TriangleAlert class="size-3 text-warning" aria-hidden="true" />
            </span>
          </Tooltip>
        </template>
        <template #subtitle>
          <!-- Beside a wide price (a limit move, an extended-hours line) the status gives way
               first, truncated with its hover; the code and the market keep their width. -->
          <span class="shrink-0">{{ label.code }}</span>
          <Tooltip :text="extras.data.value?.sector ?? undefined">
            <span class="shrink-0">{{ market.label }}</span>
          </Tooltip>
          <!-- The sector gives way in a narrow header (the market's hover keeps it) and
               truncates where it shows. -->
          <Tooltip v-if="extras.data.value?.sector" :text="extras.data.value.sector">
            <span class="hidden min-w-0 truncate @[22rem]/header:block">{{
              extras.data.value.sector
            }}</span>
          </Tooltip>
          <Tooltip :text="phase.label">
            <span class="min-w-0 truncate">{{ phase.label }}</span>
          </Tooltip>
        </template>
        <div v-if="quote" class="shrink-0 text-right" :class="trendClass(change(quote))">
          <div class="text-xl font-semibold">{{ formatPriceOf(instrumentId, quote.price) }}</div>
          <div class="text-xs font-medium">
            {{ formatChangeOf(instrumentId, change(quote), quote.prevClose) }}
            {{ formatPercent(changeRatio(quote)) }}
          </div>
          <!-- Extended hours: 11 px and 400 against the regular 20 px and 12 px 500; only the move
               keeps a trend colour. The trade time shows only where the name is not squeezed (the hover has it). -->
          <Tooltip v-if="extended" :text="extended.hint">
            <div class="flex justify-end gap-1 text-2xs whitespace-nowrap text-subtle-foreground">
              <span>{{ extended.session }}</span>
              <span class="hidden @[30rem]/header:inline">{{ extended.stamp }}</span>
              <span class="text-muted-foreground">{{ extended.price }}</span>
              <span :class="extended.tone">{{ extended.percent }}</span>
            </div>
          </Tooltip>
        </div>
        <div v-else-if="!quotes.errors.value.tw && !quotes.errors.value.other" class="space-y-1.5">
          <Skeleton class="ml-auto h-5 w-20" />
          <Skeleton class="ml-auto h-3 w-14" />
        </div>
        <PinButton :instrument-id="instrumentId" :label="label.name" />
        <WatchlistMenu :instrument-id="instrumentId" :label="label.name" />
      </PageHeader>
      <!-- 注意、處置 in full: the facts on the first line, the exchange's words under it. -->
      <div
        v-if="flags && flagsOpen"
        id="trading-flags"
        class="scroll-y max-h-36 border-y px-3 py-2 text-xs"
      >
        <dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
          <template v-for="(line, index) in flags.lines" :key="index">
            <dt class="pt-px"><FlagTag :tag="line.tag" /></dt>
            <dd class="min-w-0">
              <p>{{ line.summary }}</p>
              <p v-for="reason in line.reasons" :key="reason" class="text-muted-foreground">
                {{ reason }}
              </p>
            </dd>
          </template>
        </dl>
        <p class="mt-1.5 text-2xs text-subtle-foreground">
          來自{{ exchangeOf(instrumentId) }}的公告
        </p>
      </div>
      <StockTags
        v-if="quote && settings.settings.value?.watchlistChanges"
        :instrument-id="instrumentId"
        :quote="quote"
        @show="showFeature"
      />
      <ErrorState
        v-if="quoteError"
        class="h-auto"
        title="無法取得報價"
        :detail="describeFailure(quoteError)"
        @retry="quotes.refetch()"
      />
    </div>

    <TabsRoot
      v-if="expanded !== 'lower'"
      v-model="upperTab"
      as="section"
      aria-label="上半區"
      class="flex min-h-0 flex-col"
      :class="expanded === 'upper' || fullscreen ? 'flex-1' : 'shrink-0'"
    >
      <ZoneTabRow
        v-show="!fullscreen"
        ref="upperRow"
        zone="upper"
        :tabs="layout.upper"
        :selected="upperTab"
        :expanded="expanded === 'upper'"
        @toggle="toggle('upper')"
      />
      <!-- tabindex -1: the zone's own scroller (or its controls) is the Tab stop; reka's default 0
           would add a second stop over the same content. -->
      <TabsContent
        :value="upperTab"
        data-zone-content="upper"
        tabindex="-1"
        class="flex min-h-0 flex-col overflow-hidden"
        :class="expanded === 'upper' || fullscreen ? 'flex-1' : ''"
        :style="expanded === 'upper' || fullscreen ? undefined : { height: `${heights.upper}px` }"
        @scroll.capture="onZoneScroll('upper', $event)"
        @wheel.passive="onZoneInput"
        @touchmove.passive="onZoneInput"
        @pointerdown="onZoneInput"
        @keydown="onZoneInput"
      >
        <UpperZone
          v-model:fullscreen="fullscreen"
          :instrument-id="instrumentId"
          :kind="kind"
          :tab="upperTab"
          :subs="upperSubs"
          :sub="upperSub"
          :expanded="expanded === 'upper'"
          :quote="quote"
          :extras="extras.data.value"
          :extras-loading="extras.isLoading.value"
          :figures="figures"
          :summary="summary"
          :pattern="pattern"
          @update:sub="upperSub = $event"
          @open-group="emit('openGroup', $event)"
          @open-instrument="emit('openInstrument', $event)"
          @pick-pattern="emit('pickPattern', $event)"
          @screen="emit('screen')"
        />
      </TabsContent>
    </TabsRoot>

    <TabsRoot
      v-if="expanded !== 'upper' && !fullscreen"
      v-model="lowerTab"
      as="section"
      aria-label="下半區"
      class="flex min-h-0 flex-1 flex-col"
    >
      <ZoneTabRow
        ref="lowerRow"
        zone="lower"
        :tabs="layout.lower"
        :selected="lowerTab"
        :expanded="expanded === 'lower'"
        :alerts="armedAlerts"
        @toggle="toggle('lower')"
      />
      <TabsContent
        :value="lowerTab"
        tabindex="-1"
        class="flex min-h-0 flex-1 flex-col overflow-hidden"
        @scroll.capture="onZoneScroll('lower', $event)"
        @wheel.passive="onZoneInput"
        @touchmove.passive="onZoneInput"
        @pointerdown="onZoneInput"
        @keydown="onZoneInput"
      >
        <LowerZone
          :instrument-id="instrumentId"
          :tab="lowerTab"
          :expanded="expanded === 'lower'"
          :name="label.name"
          :quote="quote"
          :quotes="quotes.data.value"
          :quotes-loading="quotes.isLoading.value"
          :extras="extras.data.value"
          :extras-loading="extras.isLoading.value"
          :figures="figures"
          @edit-alert="emit('editAlert', $event)"
          @all-alerts="emit('allAlerts')"
        />
      </TabsContent>
    </TabsRoot>
  </article>
</template>
