<script setup lang="ts">
import { Check, Plus, Search, X } from '@lucide/vue'
import { refDebounced } from '@vueuse/core'
import {
  ComboboxAnchor,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxRoot,
  ComboboxViewport,
} from 'reka-ui'
import { computed, ref } from 'vue'

import { mergeSearchResults, normalizeQuery } from '@/domain/directory'
import { venueOf, type InstrumentId } from '@/domain/instrument'
import { MARKETS } from '@/domain/market'
import { WatchlistError } from '@/domain/watchlist'
import { useLocalDirectory, useUsSearch } from '@/queries/directory'
import { useWatchlist } from '@/stores/watchlist'

const emit = defineEmits<{ error: [message: string] }>()

const term = ref('')
const debounced = refDebounced(term, 250)
const active = computed(() => normalizeQuery(term.value).length > 0)

// The directory (~680 KB upstream) is fetched only once the user starts typing.
const directory = useLocalDirectory(active)
const us = useUsSearch(debounced)
const watchlist = useWatchlist()

const results = computed(() =>
  active.value
    ? mergeSearchResults(directory.data.value ?? [], us.data.value ?? [], term.value)
    : [],
)
const inGroup = computed(() => new Set(watchlist.activeGroup.value?.items ?? []))
const loading = computed(() => directory.isFetching.value || us.isFetching.value)

function add(id: InstrumentId | undefined) {
  if (!id || inGroup.value.has(id)) return
  try {
    watchlist.add(id)
  } catch (error) {
    if (error instanceof WatchlistError) emit('error', error.message)
    else throw error
  }
}
</script>

<template>
  <ComboboxRoot
    :model-value="undefined"
    :ignore-filter="true"
    :reset-search-term-on-blur="false"
    :reset-search-term-on-select="false"
    :open="active"
    class="relative"
    @update:model-value="add($event as InstrumentId | undefined)"
  >
    <ComboboxAnchor
      class="flex h-8 items-center gap-2 rounded-md border border-transparent bg-surface-sunken px-2.5 transition-colors focus-within:border-ring focus-within:bg-surface"
    >
      <Search class="size-4 shrink-0 text-subtle-foreground" />
      <ComboboxInput
        v-model="term"
        placeholder="代號、名稱或美股 ticker"
        class="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-subtle-foreground"
        @keydown.esc="term = ''"
      />
      <button
        v-if="term"
        type="button"
        aria-label="清除"
        class="text-muted-foreground hover:text-foreground"
        @click="term = ''"
      >
        <X class="size-3.5" />
      </button>
    </ComboboxAnchor>

    <ComboboxContent
      position="inline"
      class="absolute inset-x-0 top-9 z-10 max-h-80 overflow-hidden rounded-lg border bg-surface-raised shadow-lg"
    >
      <ComboboxViewport class="max-h-80 overflow-y-auto p-1">
        <ComboboxEmpty class="px-2 py-3 text-center text-xs text-muted-foreground">
          {{ loading ? '搜尋中…' : '找不到符合的商品' }}
        </ComboboxEmpty>
        <ComboboxItem
          v-for="entry in results"
          :key="entry.id"
          :value="entry.id"
          class="flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 data-highlighted:bg-accent"
        >
          <span class="w-16 shrink-0 font-medium">{{ entry.code }}</span>
          <span class="min-w-0 flex-1 truncate">{{ entry.name }}</span>
          <span class="shrink-0 text-2xs text-subtle-foreground">{{
            MARKETS[venueOf(entry.id)].label
          }}</span>
          <Check v-if="inGroup.has(entry.id)" class="size-3.5 shrink-0 text-muted-foreground" />
          <Plus v-else class="size-3.5 shrink-0 text-muted-foreground" />
        </ComboboxItem>
      </ComboboxViewport>
    </ComboboxContent>
  </ComboboxRoot>
</template>
