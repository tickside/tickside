<script setup lang="ts">
import { Columns3, Plus, X } from '@lucide/vue'
import { computed, defineAsyncComponent, h } from 'vue'

import { WatchlistError } from '@/domain/watchlist'
import { useIntradayCandles } from '@/queries/candles'
import { useQuotes } from '@/queries/quotes'
import { useSettings } from '@/stores/settings'
import { useWatchlist } from '@/stores/watchlist'
import { cn } from '@/ui/cn'

import { columnsNeed, resolveColumns } from './columns'
import WatchlistCell from './WatchlistCell.vue'

// The column menu pulls in reka's DropdownMenu; load it after first paint.
const ColumnMenu = defineAsyncComponent({
  loader: () => import('./ColumnMenu.vue'),
  loadingComponent: () =>
    h('span', { class: 'p-1 text-subtle-foreground' }, h(Columns3, { class: 'size-3.5' })),
  delay: 0,
})

const emit = defineEmits<{ error: [message: string] }>()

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

function addGroup() {
  attempt(() => watchlist.createGroup(`群組${(watchlist.groups.value?.length ?? 0) + 1}`))
}
</script>

<template>
  <section>
    <nav class="flex items-center gap-1 pb-2">
      <div class="flex min-w-0 flex-1 [scrollbar-width:none] items-center gap-1 overflow-x-auto">
        <button
          v-for="group in watchlist.groups.value"
          :key="group.id"
          type="button"
          :class="
            cn(
              'shrink-0 rounded px-2 py-0.5 text-xs',
              group.id === watchlist.activeGroup.value?.id
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-accent',
            )
          "
          @click="watchlist.setActiveGroup(group.id)"
        >
          {{ group.name }}
        </button>
        <button
          type="button"
          aria-label="新增群組"
          class="shrink-0 rounded p-1 text-muted-foreground hover:bg-accent"
          @click="addGroup"
        >
          <Plus class="size-3.5" />
        </button>
      </div>
      <ColumnMenu />
    </nav>

    <p v-if="items.length === 0" class="py-8 text-center text-xs text-muted-foreground">
      用上方搜尋加入股票、期貨或美股
    </p>
    <div v-else class="rounded-md border bg-surface">
      <div class="flex items-center gap-2 border-b px-3 py-1 text-2xs text-subtle-foreground">
        <div class="min-w-0 flex-1">名稱</div>
        <div
          v-for="column in columns"
          :key="column.id"
          :class="cn('shrink-0 text-right', column.width)"
        >
          {{ column.label }}
        </div>
        <div class="w-3.5 shrink-0" />
      </div>
      <ul class="divide-y">
        <li v-for="id in items" :key="id" class="group flex items-center gap-2 px-3 py-1.5">
          <div class="min-w-0 flex-1">
            <div class="truncate text-sm">{{ quotes.data.value[id]?.name ?? id }}</div>
            <div class="text-2xs text-subtle-foreground">{{ id.split(':')[1] }}</div>
          </div>
          <WatchlistCell
            v-for="column in columns"
            :key="column.id"
            :column="column"
            :instrument-id="id"
            :quote="quotes.data.value[id]"
            :intraday="intraday.data.value?.[id]"
          />
          <button
            type="button"
            aria-label="移除"
            class="invisible shrink-0 text-muted-foreground group-hover:visible hover:text-foreground"
            @click="watchlist.remove(id)"
          >
            <X class="size-3.5" />
          </button>
        </li>
      </ul>
    </div>
  </section>
</template>
