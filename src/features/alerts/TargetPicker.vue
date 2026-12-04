<script setup lang="ts">
import { Plus, Search, X } from '@lucide/vue'
import { refDebounced } from '@vueuse/core'
import { computed, ref } from 'vue'

import { MAX_TARGETS } from '@/domain/alerts'
import { mergeSearchResults, normalizeQuery } from '@/domain/directory'
import type { InstrumentId } from '@/domain/instrument'
import { MARKETS } from '@/domain/market'
import { venueOf } from '@/domain/instrument'
import { useLocalDirectory, useUsSearch } from '@/queries/directory'
import { useWatchlist } from '@/stores/watchlist'
import { cn } from '@/ui/cn'

/**
 * What an alert watches: instruments picked one by one, or a watchlist group (which the alert
 * then follows as it changes). Names come from the caller, which already has the quotes.
 */
const kind = defineModel<'instruments' | 'group'>('kind', { required: true })
const ids = defineModel<InstrumentId[]>('ids', { required: true })
const groupId = defineModel<string | null>('groupId', { required: true })
defineProps<{ nameOf: (id: InstrumentId) => string }>()

const watchlist = useWatchlist()
const groups = computed(() => watchlist.groups.value ?? [])

const term = ref('')
const debounced = refDebounced(term, 250)
const searching = computed(() => normalizeQuery(term.value).length > 0)
const directory = useLocalDirectory(searching)
const us = useUsSearch(debounced)
const results = computed(() =>
  searching.value
    ? mergeSearchResults(directory.data.value ?? [], us.data.value ?? [], term.value).slice(0, 6)
    : [],
)

function add(id: InstrumentId) {
  if (!ids.value.includes(id) && ids.value.length < MAX_TARGETS) ids.value = [...ids.value, id]
  term.value = ''
}
function remove(id: InstrumentId) {
  ids.value = ids.value.filter((existing) => existing !== id)
}

const segment = (active: boolean) =>
  cn(
    'h-6 rounded-md px-2.5 text-xs transition-colors',
    active
      ? 'bg-accent font-medium text-foreground'
      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
  )
</script>

<template>
  <div class="space-y-2">
    <div class="flex gap-1" role="radiogroup" aria-label="對象種類">
      <button
        type="button"
        role="radio"
        :aria-checked="kind === 'instruments'"
        :class="segment(kind === 'instruments')"
        @click="kind = 'instruments'"
      >
        指定商品
      </button>
      <button
        type="button"
        role="radio"
        :aria-checked="kind === 'group'"
        :class="segment(kind === 'group')"
        @click="kind = 'group'"
      >
        自選群組
      </button>
    </div>

    <template v-if="kind === 'instruments'">
      <ul v-if="ids.length > 0" class="flex flex-wrap gap-1" aria-label="已選的商品">
        <li
          v-for="id in ids"
          :key="id"
          class="flex h-6 items-center gap-1 rounded-md bg-accent pr-0.5 pl-2 text-xs"
        >
          {{ nameOf(id) }}
          <button
            type="button"
            :aria-label="`移除${nameOf(id)}`"
            class="grid size-5 place-items-center rounded text-subtle-foreground hover:bg-background hover:text-foreground"
            @click="remove(id)"
          >
            <X class="size-3" />
          </button>
        </li>
      </ul>
      <div class="relative">
        <label
          class="flex h-8 items-center gap-2 rounded-md border border-transparent bg-surface-sunken px-2.5 focus-within:border-ring focus-within:bg-surface"
        >
          <Search class="size-3.5 shrink-0 text-subtle-foreground" />
          <input
            v-model="term"
            type="text"
            class="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-subtle-foreground"
            :placeholder="
              ids.length >= MAX_TARGETS
                ? `最多 ${MAX_TARGETS} 檔`
                : '加入商品：代號、名稱或美股 ticker'
            "
            :disabled="ids.length >= MAX_TARGETS"
            aria-label="加入商品"
            @keydown.enter.prevent="results[0] && add(results[0].id)"
            @keydown.esc="term && ($event.preventDefault(), (term = ''))"
          />
        </label>
        <ul v-if="results.length > 0" class="mt-1 rounded-md border p-1" aria-label="搜尋結果">
          <li v-for="entry in results" :key="entry.id">
            <button
              type="button"
              class="flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent"
              @click="add(entry.id)"
            >
              <span class="w-14 shrink-0 font-medium">{{ entry.code }}</span>
              <span class="min-w-0 flex-1 truncate">{{ entry.name }}</span>
              <span class="text-2xs text-subtle-foreground">{{
                MARKETS[venueOf(entry.id)].label
              }}</span>
              <Plus v-if="!ids.includes(entry.id)" class="size-3.5 text-subtle-foreground" />
            </button>
          </li>
        </ul>
      </div>
    </template>

    <div v-else role="radiogroup" aria-label="群組" class="space-y-0.5">
      <label
        v-for="group in groups"
        :key="group.id"
        class="relative flex h-7 cursor-pointer items-center gap-2 rounded-md px-2 text-sm hover:bg-accent has-checked:bg-accent has-focus-visible:outline-2 has-focus-visible:outline-ring"
      >
        <input
          v-model="groupId"
          type="radio"
          class="sr-only"
          name="alert-group"
          :value="group.id"
        />
        <span class="flex-1 truncate" :class="groupId === group.id && 'font-medium'">{{
          group.name
        }}</span>
        <span class="text-2xs text-subtle-foreground">{{ group.items.length }} 檔</span>
      </label>
      <p class="pt-1 text-2xs text-subtle-foreground">群組之後加入或移除的商品，提醒會跟著變動。</p>
    </div>
  </div>
</template>
