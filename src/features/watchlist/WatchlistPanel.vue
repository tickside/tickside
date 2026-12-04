<script setup lang="ts">
import { Plus, X } from '@lucide/vue'
import { computed } from 'vue'

import { change, changeRatio } from '@/domain/quote'
import { WatchlistError } from '@/domain/watchlist'
import { useQuotes } from '@/queries/quotes'
import { useWatchlist } from '@/stores/watchlist'
import { cn } from '@/ui/cn'
import { formatPercent, formatPrice, formatSigned, trendClass } from '@/ui/format'

const emit = defineEmits<{ error: [message: string] }>()

const watchlist = useWatchlist()
const items = computed(() => watchlist.activeGroup.value?.items ?? [])
const quotes = useQuotes(items)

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
    <nav class="flex [scrollbar-width:none] items-center gap-1 overflow-x-auto pb-2">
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
    </nav>

    <p v-if="items.length === 0" class="py-8 text-center text-xs text-muted-foreground">
      用上方搜尋加入股票、期貨或美股
    </p>
    <ul v-else class="divide-y rounded-md border bg-surface">
      <li v-for="id in items" :key="id" class="group flex items-center gap-2 px-3 py-1.5">
        <div class="min-w-0 flex-1">
          <div class="truncate text-sm">{{ quotes.data.value[id]?.name ?? id }}</div>
          <div class="text-2xs text-subtle-foreground">{{ id.split(':')[1] }}</div>
        </div>
        <template v-if="quotes.data.value[id]">
          <div class="w-20 text-right text-sm font-medium tabular-nums">
            {{ formatPrice(quotes.data.value[id]?.price) }}
          </div>
          <div
            class="w-24 text-right text-xs tabular-nums"
            :class="trendClass(change(quotes.data.value[id]!))"
          >
            <div>{{ formatSigned(change(quotes.data.value[id]!)) }}</div>
            <div>{{ formatPercent(changeRatio(quotes.data.value[id]!)) }}</div>
          </div>
        </template>
        <div v-else class="w-44 text-right text-xs text-muted-foreground">—</div>
        <button
          type="button"
          aria-label="移除"
          class="invisible text-muted-foreground group-hover:visible hover:text-foreground"
          @click="watchlist.remove(id)"
        >
          <X class="size-3.5" />
        </button>
      </li>
    </ul>
  </section>
</template>
