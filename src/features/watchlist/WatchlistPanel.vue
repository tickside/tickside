<script setup lang="ts">
import { computed } from 'vue'

import { technicalSnapshot, type TechnicalSnapshot } from '@/compute/technical'
import type { InstrumentId } from '@/domain/instrument'
import { marketOf } from '@/domain/market'
import { WatchlistError } from '@/domain/watchlist'
import { useIntradayCandles } from '@/queries/candles'
import { useQuotes } from '@/queries/quotes'
import { useDailyReferences } from '@/queries/technical'
import { useSettings } from '@/stores/settings'
import { useWatchlist } from '@/stores/watchlist'

import { columnsNeed, resolveView, viewColumns, type RowData } from './columns'
import GroupTabs from './GroupTabs.vue'
import { sortItems } from './sort'
import WatchlistTable from './WatchlistTable.vue'

const emit = defineEmits<{ error: [message: string]; open: [id: InstrumentId] }>()

const watchlist = useWatchlist()
const settings = useSettings()
const items = computed(() => watchlist.activeGroup.value?.items ?? [])
const customIds = computed(() => settings.settings.value?.watchlistColumns ?? null)
const view = computed(() =>
  resolveView(settings.settings.value?.watchlistView ?? null, customIds.value),
)
const columns = computed(() => viewColumns(view.value, customIds.value))

// Only the data the visible columns need is fetched.
const quotes = useQuotes(items)
const intraday = useIntradayCandles(items, () => columnsNeed(columns.value, 'intraday'))
const daily = useDailyReferences(items, () => columnsNeed(columns.value, 'daily'))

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

function rowOf(id: InstrumentId): RowData | undefined {
  const quote = quotes.data.value[id]
  return quote && { quote, technical: technical.value[id] ?? null }
}

// A sort on a column that is no longer shown would reorder rows for no visible reason.
const sort = computed(() => {
  const current = watchlist.sort.value
  return current && columns.value.some((column) => column.id === current.column) ? current : null
})
const rows = computed(() => sortItems(items.value, sort.value, rowOf))

function attempt(action: () => void) {
  try {
    action()
  } catch (error) {
    if (error instanceof WatchlistError) emit('error', error.message)
    else throw error
  }
}
</script>

<template>
  <section>
    <GroupTabs :attempt="attempt" :view-label="view.label" />
    <p v-if="items.length === 0" class="px-3 py-10 text-center text-xs text-muted-foreground">
      這個群組還是空的。用上方的搜尋加入股票、期貨或美股。
    </p>
    <WatchlistTable
      v-else
      :items="rows"
      :columns="columns"
      :sort="sort"
      :attempt="attempt"
      :quotes="quotes.data.value"
      :intraday="intraday.data.value"
      :technical="technical"
      @open="emit('open', $event)"
    />
  </section>
</template>
