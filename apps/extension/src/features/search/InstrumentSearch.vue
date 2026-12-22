<script setup lang="ts">
import { Check, ChevronRight, Plus, Search, X } from '@lucide/vue'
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
import { computed, nextTick, ref, shallowRef, watch } from 'vue'

import {
  mergeSearchResults,
  normalizeQuery,
  type DirectoryEntry,
} from '@tickside/core/domain/directory'
import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { MARKETS } from '@tickside/core/domain/market'
import type { StockGroup, StockGroupKind } from '@tickside/core/domain/stock-groups'
import { GROUP_NOUN } from '@/features/market/group-summary'
import { addToGroup, removeFromGroup } from '@/features/watchlist/actions'
import { flagsView } from '@/features/watchlist/trading-flags'
import { useMarketCalendars } from '@/queries/calendars'
import { useLocalDirectory, useUsSearch } from '@/queries/directory'
import { useTradingFlags } from '@/queries/trading-notices'
import { useSettings } from '@/stores/settings'
import { useWatchlist } from '@/stores/watchlist'
import { cn } from '@/ui/cn'
import { FlagTag } from '@/ui/flag-tag'
import { revealInStrip, wheelToHorizontal } from '@/ui/scroll'
import Tooltip from '@/ui/tooltip/Tooltip'

import { groupOfValue, groupValue, matchGroups, searchRows } from './search-rows'

/**
 * Global search, the same on every page:
 * - Choosing a result (click, Enter) opens its detail page; the box then clears and closes.
 * - Each row's ＋ adds it to the current group (✓ removes it) and keeps the list open for more.
 *   Shift+Enter does the same for the highlighted row.
 * - The footer switches the current group: the same one the watchlist shows and every quick ＋
 *   in the app adds to (one "current group" everywhere).
 * - Concept, business-group and electronics-industry names are found too; choosing one opens its
 *   constituents (the names load when the box is first focused, not with it).
 * - The list closes on Esc, on a click outside, and when the box is emptied.
 */
const emit = defineEmits<{ open: [id: InstrumentId]; openGroup: [group: StockGroup]; blur: [] }>()

const term = ref('')
const debounced = refDebounced(term, 250)
const active = computed(() => normalizeQuery(term.value).length > 0)

// The directory (~680 KB upstream) is fetched only once the user starts typing.
const directory = useLocalDirectory(active)
const us = useUsSearch(debounced)
const watchlist = useWatchlist()
// Work mode (terminal theme): a shell prompt instead of the magnifier and the market wording.
const settings = useSettings()
const working = computed(() => Boolean(settings.settings.value?.workMode))

const results = computed(() =>
  active.value
    ? mergeSearchResults(directory.data.value ?? [], us.data.value ?? [], term.value)
    : [],
)

const isOpen = ref(false)
const open = computed({
  get: () => isOpen.value && active.value,
  set: (value: boolean) => (isOpen.value = value),
})

// The 201 group names (~1.9 KB gzip) load when the box is focused, so the first load never has
// them. Not on the first keystroke: groups arriving after the list would slide in above the
// highlighted row, and Enter would open something other than the first row.
const groupNames = shallowRef<Readonly<Record<StockGroupKind, readonly string[]>> | null>(null)
watch(
  () => isOpen.value || active.value,
  (on) => {
    if (on && !groupNames.value)
      void import('@tickside/core/domain/stock-groups').then(
        (module) => (groupNames.value = module.STOCK_GROUP_NAMES),
      )
  },
  { immediate: true },
)

// 注意、處置 on the results (the day's lists are shared with every other screen).
const trading = useTradingFlags(() => results.value.map((entry) => entry.id))
const calendars = useMarketCalendars()

const view = computed(() =>
  searchRows(
    results.value,
    active.value && groupNames.value ? matchGroups(groupNames.value, term.value) : [],
    term.value,
  ).map((row) =>
    row.type === 'group'
      ? { key: groupValue(row.group), group: row.group }
      : {
          key: row.entry.id,
          entry: row.entry,
          flags: flagsView(trading.flagsOf.value(row.entry.id), calendars.value.tse),
        },
  ),
)
const loading = computed(() => directory.isFetching.value || us.isFetching.value)

// reka highlights the first row only when the list goes from empty to filled. Rows arriving above
// the highlighted one (the directory after the group names, a US ticker after the debounce) would
// leave Enter on a row that is no longer first: 台積電 would open the concept, not the stock.
const root = ref<{ highlightFirstItem?: () => void }>()
watch(
  () => view.value[0]?.key,
  (first) => {
    if (first) void nextTick(() => root.value?.highlightFirstItem?.())
  },
)

const groups = computed(() => watchlist.groups.value ?? [])
const target = computed(() => watchlist.activeGroup.value)
const inTarget = computed(() => new Set(target.value?.items ?? []))

function toggle(entry: DirectoryEntry) {
  const group = target.value
  if (!group) return
  if (inTarget.value.has(entry.id)) removeFromGroup(entry.id, group.id, entry.name)
  else addToGroup(entry.id, group.id, entry.name)
}

const input = ref<InstanceType<typeof ComboboxInput>>()
function close() {
  term.value = ''
  isOpen.value = false
  ;(input.value?.$el as HTMLInputElement | undefined)?.blur()
}

function openResult(value: string | undefined) {
  if (!value) return
  const group = groupOfValue(value)
  close()
  if (group) emit('openGroup', group)
  else emit('open', value as InstrumentId)
}

defineExpose({
  focus: () => (input.value?.$el as HTMLInputElement | undefined)?.focus(),
})

// Keep the current group's chip in view (Alt+↑↓ or a change elsewhere, with many groups).
const chips = ref<HTMLElement>()
watch([() => target.value?.id, open], async () => {
  await nextTick()
  revealInStrip(chips.value)
})

/** Alt+↑ / Alt+↓: the keyboard way to switch the current group from inside the box. */
function cycleGroup(step: -1 | 1) {
  const list = groups.value
  const index = list.findIndex((group) => group.id === target.value?.id)
  const next = list[(index + step + list.length) % list.length]
  if (next) watchlist.setActiveGroup(next.id)
}

const highlighted = ref<InstrumentId | null>(null)
function onHighlight(payload: { value: unknown } | undefined) {
  highlighted.value = (payload?.value as InstrumentId | undefined) ?? null
}
function addHighlighted() {
  const entry = results.value.find((result) => result.id === highlighted.value)
  if (entry) toggle(entry)
}

// Esc: close the list first, then clear the box; an empty box lets Esc leave the field. Each
// step is consumed (preventDefault) so the popup does not close (app/navigation.ts).
function onEscape(event: KeyboardEvent) {
  if (open.value) {
    isOpen.value = false
    event.preventDefault()
  } else if (term.value) {
    term.value = ''
    event.preventDefault()
  }
}
</script>

<template>
  <ComboboxRoot
    ref="root"
    v-model:open="open"
    :model-value="undefined"
    :ignore-filter="true"
    :reset-search-term-on-blur="false"
    :reset-search-term-on-select="false"
    :open-on-focus="true"
    class="relative"
    @update:model-value="openResult($event as string | undefined)"
    @highlight="onHighlight"
  >
    <!-- Capture phase: reka's Enter handler is on the input itself, so only stopping the event
         before it reaches the input keeps Shift+Enter from also opening the result. -->
    <ComboboxAnchor
      class="flex h-8 items-center gap-2 rounded-md border border-transparent bg-surface-sunken px-2.5 transition-colors focus-within:border-ring focus-within:bg-surface"
      @keydown.capture.shift.enter.exact.prevent.stop="addHighlighted"
      @keydown.capture.alt.up.prevent.stop="cycleGroup(-1)"
      @keydown.capture.alt.down.prevent.stop="cycleGroup(1)"
    >
      <span v-if="working" class="shrink-0 text-sm text-subtle-foreground">$</span>
      <Search v-else class="size-4 shrink-0 text-subtle-foreground" />
      <ComboboxInput
        ref="input"
        v-model="term"
        :placeholder="working ? 'grep' : '代號、名稱或美股 ticker'"
        class="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-subtle-foreground"
        @keydown.esc="onEscape"
        @blur="emit('blur')"
      />
      <Tooltip v-if="term" text="清除">
        <button
          type="button"
          aria-label="清除"
          class="text-muted-foreground hover:text-foreground"
          @click="term = ''"
        >
          <X class="size-3.5" />
        </button>
      </Tooltip>
    </ComboboxAnchor>

    <ComboboxContent
      position="inline"
      class="absolute inset-x-0 top-9 z-10 overflow-hidden rounded-lg border bg-surface-raised shadow-lg"
    >
      <!-- mousedown kept from moving focus: the input must not blur mid-click, because on pushed
           pages a blurred search folds away and would take the clicked result with it. -->
      <ComboboxViewport class="scroll-y max-h-72 p-1" @mousedown.prevent>
        <ComboboxEmpty class="px-2 py-3 text-center text-xs text-muted-foreground">
          {{ loading ? '搜尋中…' : '找不到符合的商品' }}
        </ComboboxEmpty>
        <template v-for="row in view" :key="row.key">
          <!-- A group: its kind where a code goes, › where ＋ goes (it opens; nothing to add). -->
          <Tooltip
            v-if="row.group"
            :text="`打開${GROUP_NOUN[row.group.kind]}「${row.group.name}」的成分股`"
          >
            <ComboboxItem
              :value="row.key"
              class="flex h-8 cursor-pointer items-center gap-2 rounded-md pr-0.5 pl-2 data-highlighted:bg-accent-raised"
            >
              <span class="w-16 shrink-0 text-muted-foreground">{{
                GROUP_NOUN[row.group.kind]
              }}</span>
              <span class="min-w-0 flex-1 truncate">{{ row.group.name }}</span>
              <span class="grid size-7 shrink-0 place-items-center text-subtle-foreground">
                <ChevronRight class="size-3.5" aria-hidden="true" />
              </span>
            </ComboboxItem>
          </Tooltip>
          <ComboboxItem
            v-else-if="row.entry"
            :value="row.entry.id"
            class="group flex h-8 cursor-pointer items-center gap-2 rounded-md pr-0.5 pl-2 data-highlighted:bg-accent-raised"
          >
            <span class="w-16 shrink-0 font-medium">{{ row.entry.code }}</span>
            <!-- 注意、處置 after the name, which truncates first. -->
            <span class="flex min-w-0 flex-1 items-center gap-1.5">
              <span class="truncate">{{ row.entry.name }}</span>
              <Tooltip v-if="row.flags" :text="row.flags.hint">
                <FlagTag :tag="row.flags.primary" />
              </Tooltip>
            </span>
            <span class="shrink-0 text-2xs text-subtle-foreground">
              {{ MARKETS[venueOf(row.entry.id)].label }}
            </span>
            <Tooltip
              :text="
                inTarget.has(row.entry.id)
                  ? `移出「${target?.name}」`
                  : `加入「${target?.name}」（Shift+Enter）`
              "
            >
              <button
                type="button"
                tabindex="-1"
                :aria-label="
                  inTarget.has(row.entry.id)
                    ? `把 ${row.entry.name} 移出「${target?.name}」`
                    : `把 ${row.entry.name} 加入「${target?.name}」`
                "
                :class="
                  cn(
                    'grid size-7 shrink-0 place-items-center rounded-md hover:bg-background hover:text-foreground',
                    inTarget.has(row.entry.id) ? 'text-primary' : 'text-muted-foreground',
                  )
                "
                @mousedown.prevent
                @click.stop="toggle(row.entry)"
              >
                <Check v-if="inTarget.has(row.entry.id)" class="size-3.5" />
                <Plus v-else class="size-3.5" />
              </button>
            </Tooltip>
          </ComboboxItem>
        </template>
      </ComboboxViewport>
      <!-- Current group. mousedown is prevented so the input keeps focus and the list stays open. -->
      <div
        class="flex h-9 items-center gap-1 border-t px-2 text-2xs text-subtle-foreground"
        @mousedown.prevent
      >
        <Tooltip text="Alt+↑↓ 切換">
          <span class="shrink-0 pr-1">目前群組</span>
        </Tooltip>
        <div
          ref="chips"
          class="relative flex min-w-0 flex-1 [scrollbar-width:none] gap-1 overflow-x-auto"
          @wheel="wheelToHorizontal"
        >
          <button
            v-for="group in groups"
            :key="group.id"
            type="button"
            tabindex="-1"
            :aria-pressed="group.id === target?.id"
            :data-active="group.id === target?.id || undefined"
            :class="
              cn(
                'h-6 shrink-0 rounded-md px-2 text-xs transition-colors',
                group.id === target?.id
                  ? 'bg-accent-raised font-medium text-foreground'
                  : 'text-muted-foreground hover:bg-accent-raised hover:text-foreground',
              )
            "
            @click="watchlist.setActiveGroup(group.id)"
          >
            {{ group.name }}
          </button>
        </div>
      </div>
      <p
        class="flex h-6 items-center gap-3 border-t px-2 text-2xs text-subtle-foreground"
        @mousedown.prevent
      >
        <span><kbd class="font-sans">Enter</kbd> 開啟</span>
        <span><kbd class="font-sans">Shift+Enter</kbd> 加入</span>
        <span><kbd class="font-sans">Alt+↑↓</kbd> 換群組</span>
      </p>
    </ComboboxContent>
  </ComboboxRoot>
</template>
