<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, defineAsyncComponent, h, ref } from 'vue'

import { intradayFigures, type IntradayFigures } from '@tickside/core/compute/quote-metrics'
import { technicalSnapshot, type TechnicalSnapshot } from '@tickside/core/compute/technical'
import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf } from '@tickside/core/domain/market'
import { useIntradayCandles } from '@/queries/candles'
import { useMarketCalendars } from '@/queries/calendars'
import { extendedIds, useNasdaqAccess } from '@/queries/extended-quotes'
import { useQuoteExtrasList } from '@/queries/fundamentals'
import { useQuotes } from '@/queries/quotes'
import { useDailyReferences } from '@/queries/technical'
import { useTradingFlags } from '@/queries/trading-notices'
import { useSettings } from '@/stores/settings'
import { useUi } from '@/stores/ui'
import { useWatchlist } from '@/stores/watchlist'
import { endInstrumentDrag, instrumentDrag, isForeignDrag, leftArea } from '@/ui/instrument-drag'

import { dropIntoGroup } from './actions'
import { columnsNeed, resolveView, viewColumns, type RowData } from './columns'
import ExtendedHoursPrompt from './ExtendedHoursPrompt.vue'
import GroupTabs from './GroupTabs.vue'
import { sortItems } from './sort'
import {
  flagsView,
  joinNotes,
  unknownMarkets,
  unknownNote,
  unreadNote,
  type FlagsView,
} from './trading-flags'
import WatchlistTable from './WatchlistTable.vue'

// Work mode's terminal drawing (TerminalTable.vue), loaded only while work mode is on.
const TerminalTable = defineAsyncComponent(() => import('./TerminalTable.vue'))
const TerminalLog = defineAsyncComponent(() => import('./TerminalLog.vue'))

// The group's breadth under the rows (Taiwan securities only), out of the first load.
const WatchlistBreadth = defineAsyncComponent(() => import('./WatchlistBreadth.vue'))

// What is out of the ordinary in the group today. Its row is held while the chunk loads.
const WatchlistChanges = defineAsyncComponent({
  loader: () => import('./WatchlistChanges.vue'),
  loadingComponent: () => h('div', { class: 'h-7 border-t box-content' }),
  delay: 0,
})

const emit = defineEmits<{ open: [id: InstrumentId]; manage: []; groups: [] }>()

const watchlist = useWatchlist()
const settings = useSettings()
const items = computed(() => watchlist.activeGroup.value?.items ?? [])
const customIds = computed(() => settings.settings.value?.watchlistColumns ?? null)
const view = computed(() =>
  resolveView(settings.settings.value?.watchlistView ?? null, customIds.value),
)
// Work mode draws the same rows and columns as terminal text (TerminalTable.vue).
const terminal = computed(() => Boolean(settings.settings.value?.workMode))
const columns = computed(() => viewColumns(view.value, customIds.value))

// Only the data the visible columns need is fetched. US rows show their extended-hours trade.
const quotes = useQuotes(items, { extended: true })

// A group with US securities offers their extended-hours prices once (ADR 0016).
const ui = useUi()
const hasUs = computed(() => extendedIds(items.value).length > 0)
const nasdaq = useNasdaqAccess(hasUs)
const offerExtended = computed(
  () =>
    hasUs.value &&
    nasdaq.known.value &&
    !nasdaq.granted.value &&
    !ui.state.value.nasdaqPromptDismissed,
)
const intraday = useIntradayCandles(items, () => columnsNeed(columns.value, 'intraday'))
// Adjusted, as the tags are: 「站上月線」 and the column never disagree.
const daily = useDailyReferences(items, () => columnsNeed(columns.value, 'daily'), {
  adjusted: true,
})
const extras = useQuoteExtrasList(items, () => columnsNeed(columns.value, 'extras'))

// Whether a futures row is in its night session decides if 今/昨量 means anything; re-checked
// every minute as well as on every refresh.
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const calendars = useMarketCalendars()
const figures = computed(() => {
  const result: Partial<Record<InstrumentId, IntradayFigures>> = {}
  const data = extras.data.value
  if (!data || !columnsNeed(columns.value, 'extras')) return result
  for (const id of items.value) {
    result[id] = intradayFigures(
      id,
      quotes.data.value[id],
      data[id],
      now.value,
      calendars.value[venueOf(id)],
    )
  }
  return result
})

const technical = computed(() => {
  const references = daily.data.value
  const result: Partial<Record<InstrumentId, TechnicalSnapshot>> = {}
  if (!references || !columnsNeed(columns.value, 'daily')) return result
  for (const id of items.value) {
    const reference = references[id]
    const quote = quotes.data.value[id]
    if (reference && quote) {
      result[id] = technicalSnapshot(reference, quote, marketOf(id).timeZone)
    }
  }
  return result
})

// 注意、處置: fetched only while the group holds a Taiwan security (the hook decides).
const trading = useTradingFlags(items)
const flags = computed(() => {
  const result: Partial<Record<InstrumentId, FlagsView>> = {}
  for (const id of items.value) {
    const flagged = flagsView(trading.flagsOf.value(id), calendars.value.tse)
    if (flagged) result[id] = flagged
  }
  return result
})
// A missing tag must not read as a clean bill when the lists did not arrive.
const flagsUnknown = computed(() =>
  joinNotes(
    unknownNote(
      unknownMarkets(items.value, trading.unavailable.value, trading.isError.value),
      unknownMarkets(items.value, trading.warningsUnavailable.value, false),
    ),
    unreadNote(items.value, trading.unread.value),
  ),
)

function rowOf(id: InstrumentId): RowData | undefined {
  const quote = quotes.data.value[id]
  return (
    quote && {
      quote,
      technical: technical.value[id] ?? null,
      figures: figures.value[id] ?? null,
    }
  )
}

// A sort on a column that is no longer shown would reorder rows for no visible reason.
const sort = computed(() => {
  const current = watchlist.sort.value
  return current && columns.value.some((column) => column.id === current.column) ? current : null
})
const rows = computed(() => sortItems(items.value, sort.value, rowOf))

// An empty group still takes a pinned tile dragged onto it (the table that normally does is not
// rendered).
const tileOver = ref(false)
function onEmptyDragOver(event: DragEvent) {
  if (!isForeignDrag('watchlist')) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
  tileOver.value = true
}
function onEmptyDrop() {
  const drag = instrumentDrag.value
  tileOver.value = false
  if (drag && isForeignDrag('watchlist')) dropIntoGroup(drag.id, drag.label, 0)
  endInstrumentDrag()
}
</script>

<template>
  <section>
    <GroupTabs
      :view-label="terminal ? `view:${view.terminal}` : view.label"
      @manage="emit('manage')"
      @groups="emit('groups')"
    />
    <!-- Above the rows: under a long list it went unnoticed (owner 2026-12-08). -->
    <ExtendedHoursPrompt v-if="offerExtended && !terminal" />
    <WatchlistChanges
      v-if="settings.settings.value?.watchlistChanges && items.length > 0 && !terminal"
      :items="items"
      :quotes="quotes.data.value"
      :quotes-pending="quotes.awaiting.value"
      @open="emit('open', $event)"
    />
    <p
      v-if="items.length === 0"
      class="px-3 py-10 text-center text-xs text-muted-foreground transition-colors"
      :class="tileOver && 'bg-accent'"
      @dragover="onEmptyDragOver"
      @dragleave="leftArea($event) && (tileOver = false)"
      @drop.prevent="onEmptyDrop"
    >
      這個群組還是空的。用上方的搜尋加入股票、期貨或美股，或把釘選的商品拖到這裡。
    </p>
    <TerminalTable
      v-else-if="terminal"
      :items="rows"
      :columns="columns"
      :sort="sort"
      :quotes="quotes.data.value"
      :loading="quotes.isLoading.value"
      :intraday="intraday.data.value"
      :technical="technical"
      :figures="figures"
      @open="emit('open', $event)"
    />
    <WatchlistTable
      v-else
      :items="rows"
      :columns="columns"
      :sort="sort"
      :quotes="quotes.data.value"
      :loading="quotes.isLoading.value"
      :intraday="intraday.data.value"
      :technical="technical"
      :figures="figures"
      :figures-loading="extras.isLoading.value"
      :flags="flags"
      @open="emit('open', $event)"
    />
    <!-- Under the rows: a short custom group (ABF 載板) shows it at once, a long one does not
         give up a row at the top for it. Loaded after the first paint. -->
    <WatchlistBreadth
      v-if="items.length > 0 && !terminal"
      :items="items"
      :quotes="quotes.data.value"
    />
    <TerminalLog v-if="terminal" :items="items" />
    <!-- Under the rows and quiet: a note, not a prompt; nothing to do but know. -->
    <p
      v-if="items.length > 0 && flagsUnknown && !terminal"
      class="flex gap-1.5 border-t px-3 py-2 text-2xs text-subtle-foreground"
    >
      <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
      <span>{{ flagsUnknown }}</span>
    </p>
  </section>
</template>
