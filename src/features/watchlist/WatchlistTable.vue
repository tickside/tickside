<script setup lang="ts">
import { ArrowDown, ArrowUp, X } from '@lucide/vue'
import { computed, ref } from 'vue'

import type { Candle } from '@/domain/candle'
import { displayLabel } from '@/domain/directory'
import type { InstrumentId } from '@/domain/instrument'
import type { Quote } from '@/domain/quote'
import type { WatchlistSort } from '@/platform/user-data/ui-state-storage'
import { useMarketPhases } from '@/queries/market-phase'
import { useWatchlist } from '@/stores/watchlist'
import { cn } from '@/ui/cn'

import type { ColumnDef } from './columns'
import { nextSort } from './sort'
import WatchlistCell from './WatchlistCell.vue'

const props = defineProps<{
  items: readonly InstrumentId[]
  columns: readonly ColumnDef[]
  quotes: Partial<Record<InstrumentId, Quote>>
  intraday?: Partial<Record<InstrumentId, Candle[]>>
  /** Active header sort; while set, `items` is in display order and dragging is off. */
  sort: WatchlistSort | null
}>()

const emit = defineEmits<{ open: [id: InstrumentId] }>()

const watchlist = useWatchlist()
const phaseOf = useMarketPhases()

const rows = computed(() =>
  props.items.map((id) => {
    const phase = phaseOf.value(id)
    return {
      id,
      ...displayLabel(id, props.quotes[id]?.name),
      // Only off-session markets are labelled; a trading row needs no badge.
      status: phase.trading ? null : phase.label,
    }
  }),
)

// Native drag and drop: no library, ~0 KB. The drop indicator is the row's top or bottom edge.
const dragFrom = ref<number | null>(null)
const dropAt = ref<number | null>(null)

function onDragStart(event: DragEvent, index: number) {
  dragFrom.value = index
  event.dataTransfer?.setData('text/plain', props.items[index] ?? '')
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}

function onDragOver(event: DragEvent, index: number) {
  if (dragFrom.value === null) return
  event.preventDefault()
  dropAt.value = index
}

function onDrop() {
  if (dragFrom.value !== null && dropAt.value !== null) watchlist.move(dragFrom.value, dropAt.value)
  onDragEnd()
}

function onDragEnd() {
  dragFrom.value = null
  dropAt.value = null
}

const indicator = computed(() => {
  const from = dragFrom.value
  const to = dropAt.value
  if (from === null || to === null || from === to) return null
  return { index: to, edge: to > from ? 'bottom' : 'top' }
})
</script>

<template>
  <div role="table" aria-label="自選清單" class="@container">
    <div
      role="row"
      class="sticky top-0 z-[1] flex h-6 items-center gap-2 border-y bg-background px-3 text-2xs text-subtle-foreground"
    >
      <div role="columnheader" class="min-w-0 flex-1">名稱</div>
      <div
        v-for="column in columns"
        :key="column.id"
        role="columnheader"
        :aria-sort="
          sort?.column === column.id
            ? sort.direction === 'asc'
              ? 'ascending'
              : 'descending'
            : undefined
        "
        :class="cn('shrink-0 text-right', column.width)"
      >
        <button
          v-if="column.sortValue"
          type="button"
          :title="`依${column.label}排序`"
          :class="
            cn(
              'inline-flex items-center gap-0.5 rounded-sm hover:text-foreground',
              sort?.column === column.id && 'font-medium text-foreground',
            )
          "
          @click="watchlist.setSort(nextSort(sort, column.id))"
        >
          <ArrowDown
            v-if="sort?.column === column.id && sort.direction === 'desc'"
            class="size-3"
          />
          <ArrowUp v-else-if="sort?.column === column.id" class="size-3" />
          {{ column.label }}
        </button>
        <template v-else>{{ column.label }}</template>
      </div>
      <div class="w-4 shrink-0" />
    </div>
    <ul class="divide-y" @dragleave.self="dropAt = null">
      <li
        v-for="(row, index) in rows"
        :key="row.id"
        role="row"
        :draggable="sort === null"
        :class="
          cn(
            'group flex h-11 cursor-default items-center gap-2 px-3 transition-colors hover:bg-accent',
            dragFrom === index && 'opacity-40',
            indicator?.index === index &&
              indicator.edge === 'top' &&
              'shadow-[inset_0_2px_0_var(--ring)]',
            indicator?.index === index &&
              indicator.edge === 'bottom' &&
              'shadow-[inset_0_-2px_0_var(--ring)]',
          )
        "
        @dragstart="onDragStart($event, index)"
        @dragover="onDragOver($event, index)"
        @drop.prevent="onDrop"
        @dragend="onDragEnd"
        @click="emit('open', row.id)"
      >
        <div role="cell" class="min-w-0 flex-1">
          <div class="truncate text-sm font-medium">{{ row.name }}</div>
          <div class="flex gap-1.5 text-2xs whitespace-nowrap text-subtle-foreground">
            <span>{{ row.code }}</span>
            <span v-if="row.status">{{ row.status }}</span>
          </div>
        </div>
        <WatchlistCell
          v-for="column in columns"
          :key="column.id"
          role="cell"
          :column="column"
          :instrument-id="row.id"
          :quote="quotes[row.id]"
          :intraday="intraday?.[row.id]"
        />
        <button
          type="button"
          aria-label="移除"
          class="invisible grid size-4 shrink-0 place-items-center rounded text-subtle-foreground group-hover:visible hover:text-foreground"
          @click.stop="watchlist.remove(row.id)"
        >
          <X class="size-3.5" />
        </button>
      </li>
    </ul>
  </div>
</template>
