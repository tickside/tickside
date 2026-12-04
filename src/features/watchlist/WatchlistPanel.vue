<script setup lang="ts">
import { computed } from 'vue'

import type { InstrumentId } from '@/domain/instrument'
import { WatchlistError } from '@/domain/watchlist'
import { useIntradayCandles } from '@/queries/candles'
import { useQuotes } from '@/queries/quotes'
import { useSettings } from '@/stores/settings'
import { useWatchlist } from '@/stores/watchlist'

import { columnsNeed, resolveColumns } from './columns'
import GroupTabs from './GroupTabs.vue'
import WatchlistTable from './WatchlistTable.vue'

const emit = defineEmits<{ error: [message: string]; open: [id: InstrumentId] }>()

const watchlist = useWatchlist()
const settings = useSettings()
const items = computed(() => watchlist.activeGroup.value?.items ?? [])
const columns = computed(() => resolveColumns(settings.settings.value?.watchlistColumns ?? null))

// Only the data the visible columns need is fetched.
const quotes = useQuotes(items)
const intraday = useIntradayCandles(items, () => columnsNeed(columns.value, 'intraday'))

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
    <GroupTabs :attempt="attempt" />
    <p v-if="items.length === 0" class="px-3 py-10 text-center text-xs text-muted-foreground">
      這個群組還是空的。用上方的搜尋加入股票、期貨或美股。
    </p>
    <WatchlistTable
      v-else
      :items="items"
      :columns="columns"
      :quotes="quotes.data.value"
      :intraday="intraday.data.value"
      @open="emit('open', $event)"
    />
  </section>
</template>
