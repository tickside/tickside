<script setup lang="ts">
import { Plus, Search, X } from '@lucide/vue'
import { refDebounced } from '@vueuse/core'
import { computed, nextTick, ref } from 'vue'

import { MAX_TARGETS } from '@/domain/alerts'
import { mergeSearchResults, normalizeQuery } from '@tickside/core/domain/directory'
import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { MARKETS } from '@tickside/core/domain/market'
import { useLocalDirectory, useUsSearch } from '@/queries/directory'
import { useWatchlist } from '@/stores/watchlist'
import { cn } from '@/ui/cn'
import SelectField from '@/ui/select/SelectField.vue'

/**
 * What an alert watches: instruments picked one by one (chips plus an inline search), or a
 * watchlist group, which the alert then follows as it changes.
 */
const kind = defineModel<'instruments' | 'group'>('kind', { required: true })
const ids = defineModel<InstrumentId[]>('ids', { required: true })
const groupId = defineModel<string | null>('groupId', { required: true })
defineProps<{ nameOf: (id: InstrumentId) => string }>()

const watchlist = useWatchlist()
const groupOptions = computed(() => [
  {
    options: (watchlist.groups.value ?? []).map((group) => ({
      value: group.id,
      label: `${group.name}（${group.items.length} 檔）`,
    })),
  },
])
const groupModel = computed({
  get: () => groupId.value ?? '',
  set: (value: string) => (groupId.value = value || null),
})
function setKind(next: 'instruments' | 'group') {
  kind.value = next
  if (next === 'group' && !groupId.value) {
    groupId.value = watchlist.activeGroup.value?.id ?? watchlist.groups.value?.[0]?.id ?? null
  }
}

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

const loading = computed(() => directory.isFetching.value || us.isFetching.value)
const failed = computed(() => directory.isError.value && results.value.length === 0)

// With nothing picked the search box is the control; afterwards it opens from ＋ 加入.
const adding = ref(false)
const showSearch = computed(() => ids.value.length === 0 || adding.value)
const input = ref<HTMLInputElement>()
async function startAdding() {
  adding.value = true
  await nextTick()
  input.value?.focus()
}
function add(id: InstrumentId) {
  if (!ids.value.includes(id) && ids.value.length < MAX_TARGETS) ids.value = [...ids.value, id]
  term.value = ''
  adding.value = false
}
function remove(id: InstrumentId) {
  ids.value = ids.value.filter((existing) => existing !== id)
}
function onEscape(event: KeyboardEvent) {
  if (!term.value && !adding.value) return
  event.preventDefault()
  if (term.value) term.value = ''
  else adding.value = false
}

// Same as the group tabs and the rankings' segments.
const segment = (active: boolean) =>
  cn(
    'h-6 rounded-md px-2.5 text-xs transition-colors',
    active
      ? 'bg-accent font-medium text-foreground'
      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
  )
</script>

<template>
  <div class="min-w-0 space-y-2">
    <div class="flex gap-1" role="radiogroup" aria-label="對象種類">
      <button
        type="button"
        role="radio"
        :aria-checked="kind === 'instruments'"
        :class="segment(kind === 'instruments')"
        @click="setKind('instruments')"
      >
        指定商品
      </button>
      <button
        type="button"
        role="radio"
        :aria-checked="kind === 'group'"
        :class="segment(kind === 'group')"
        @click="setKind('group')"
      >
        自選群組
      </button>
    </div>

    <template v-if="kind === 'instruments'">
      <ul v-if="ids.length > 0" class="flex flex-wrap gap-1" aria-label="已選的商品">
        <li
          v-for="id in ids"
          :key="id"
          class="flex h-6 items-center gap-0.5 rounded-md bg-accent pr-0.5 pl-2 text-xs"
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
        <li v-if="!adding && ids.length < MAX_TARGETS">
          <button
            type="button"
            class="flex h-6 items-center gap-1 rounded-md px-2 text-xs text-subtle-foreground hover:bg-accent hover:text-foreground"
            @click="startAdding"
          >
            <Plus class="size-3" />加入
          </button>
        </li>
      </ul>
      <div v-if="showSearch">
        <label
          class="flex h-8 items-center gap-2 rounded-md border border-transparent bg-surface-sunken px-2.5 focus-within:border-ring focus-within:bg-surface"
        >
          <Search class="size-3.5 shrink-0 text-subtle-foreground" />
          <input
            ref="input"
            v-model="term"
            type="text"
            class="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-subtle-foreground"
            placeholder="代號、名稱或美股 ticker"
            aria-label="加入商品"
            @keydown.enter.prevent="results[0] && add(results[0].id)"
            @keydown.esc="onEscape"
            @blur="!term && ids.length > 0 && (adding = false)"
          />
        </label>
        <p
          v-if="searching && results.length === 0"
          class="px-1 pt-1.5 text-2xs text-subtle-foreground"
          role="status"
        >
          {{
            loading ? '搜尋中…' : failed ? '無法取得證券清單，稍後再試' : `找不到「${term.trim()}」`
          }}
        </p>
        <ul v-if="results.length > 0" class="mt-1 rounded-md border p-1" aria-label="搜尋結果">
          <li v-for="entry in results" :key="entry.id">
            <button
              type="button"
              class="flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent"
              @mousedown.prevent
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

    <template v-else>
      <SelectField v-model="groupModel" :groups="groupOptions" label="群組" class="w-full" />
      <p class="text-2xs text-subtle-foreground">群組之後加入或移除的商品，提醒會跟著變動。</p>
    </template>
  </div>
</template>
