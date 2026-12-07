<script setup lang="ts">
import { ArrowDown, ArrowUp, Bell, Ellipsis } from '@lucide/vue'
import { computed, defineAsyncComponent, ref, shallowRef } from 'vue'

import type { TechnicalSnapshot } from '@tickside/core/compute/technical'
import type { Candle } from '@tickside/core/domain/candle'
import { displayLabel } from '@tickside/core/domain/directory'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'
import type { WatchlistSort } from '@/platform/user-data/ui-state-storage'
import { useMarketPhases } from '@/queries/market-phase'
import { useAlerts } from '@/stores/alerts'
import { useWatchlist } from '@/stores/watchlist'
import { cn } from '@/ui/cn'

import type { ColumnDef } from './columns'
import { nextSort } from './sort'
import WatchlistCell from './WatchlistCell.vue'

// Loaded on the first right-click or ⋯ (reka's menu is already in a shared lazy chunk).
const RowMenu = defineAsyncComponent(() => import('./RowMenu.vue'))

const props = defineProps<{
  items: readonly InstrumentId[]
  columns: readonly ColumnDef[]
  quotes: Partial<Record<InstrumentId, Quote>>
  intraday?: Partial<Record<InstrumentId, Candle[]>>
  technical?: Partial<Record<InstrumentId, TechnicalSnapshot>>
  /** Active header sort; while set, `items` is in display order and dragging is off. */
  sort: WatchlistSort | null
  /** Quotes are still loading: cells without one show a skeleton instead of a dash. */
  loading?: boolean
}>()

const emit = defineEmits<{ open: [id: InstrumentId] }>()

const watchlist = useWatchlist()
const alerts = useAlerts()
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

const menu = shallowRef<{
  id: InstrumentId
  name: string
  reference: Element | { getBoundingClientRect: () => DOMRect }
  align: 'start' | 'end'
  returnFocus: HTMLElement | null
} | null>(null)

/** Right-click: the menu grows from the pointer. */
function openMenuAt(event: MouseEvent, row: { id: InstrumentId; name: string }) {
  const rowElement = event.currentTarget as HTMLElement
  const { clientX: x, clientY: y } = event
  menu.value = {
    id: row.id,
    name: row.name,
    reference: { getBoundingClientRect: () => DOMRect.fromRect({ x, y, width: 0, height: 0 }) },
    align: 'start',
    returnFocus: rowElement,
  }
}

/**
 * The menu key or Shift+F10 on a focused row opens under its ⋯ (keyboard-triggered events carry
 * no meaningful pointer position); focus returns to the row.
 */
function onRowKeydown(event: KeyboardEvent, row: { id: InstrumentId; name: string }) {
  if (event.target !== event.currentTarget) return
  if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return
  event.preventDefault()
  const rowElement = event.currentTarget as HTMLElement
  const button = rowElement.querySelector<HTMLElement>('[aria-haspopup="menu"]')
  menu.value = {
    id: row.id,
    name: row.name,
    reference: button ?? rowElement,
    align: 'end',
    returnFocus: rowElement,
  }
}

function focusSibling(event: KeyboardEvent, step: -1 | 1) {
  const row = event.currentTarget as HTMLElement
  const next = step < 0 ? row.previousElementSibling : row.nextElementSibling
  if (next instanceof HTMLElement) next.focus()
}

function openMenuFrom(event: MouseEvent, row: { id: InstrumentId; name: string }) {
  const button = event.currentTarget as HTMLElement
  menu.value = { id: row.id, name: row.name, reference: button, align: 'end', returnFocus: button }
}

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
          :title="column.hint ? `${column.hint}（點一下排序）` : `依${column.label}排序`"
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
    </div>
    <ul class="divide-y" @dragleave.self="dropAt = null">
      <li
        v-for="(row, index) in rows"
        :key="row.id"
        role="row"
        :draggable="sort === null"
        tabindex="0"
        :aria-label="row.name"
        :class="
          cn(
            'group flex h-11 cursor-default items-center gap-2 px-3 transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-offset-[-2px]',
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
        @keydown.enter.self="emit('open', row.id)"
        @keydown.up.self.prevent="focusSibling($event, -1)"
        @keydown.down.self.prevent="focusSibling($event, 1)"
        @keydown="onRowKeydown($event, row)"
        @contextmenu.prevent="openMenuAt($event, row)"
      >
        <!-- The ⋯ overlays the end of the name cell on hover or focus: it takes no width at rest
             and never covers the figures. -->
        <div role="cell" class="relative min-w-0 flex-1">
          <div class="min-w-0">
            <div class="truncate text-sm font-medium">{{ row.name }}</div>
            <div class="flex gap-1.5 text-2xs whitespace-nowrap text-subtle-foreground">
              <span>{{ row.code }}</span>
              <span v-if="row.status">{{ row.status }}</span>
              <Bell
                v-if="alerts.watched.value.has(row.id)"
                class="size-3 self-center text-primary"
                aria-label="有提醒"
              />
            </div>
          </div>
          <button
            type="button"
            tabindex="-1"
            :aria-label="`${row.name} 的選項`"
            aria-haspopup="menu"
            :class="
              cn(
                'absolute top-1/2 right-0 grid size-6 -translate-y-1/2 place-items-center rounded-md bg-accent text-subtle-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 hover:bg-background hover:text-foreground',
                menu?.id === row.id && 'bg-background text-foreground opacity-100',
              )
            "
            @click.stop="openMenuFrom($event, row)"
          >
            <Ellipsis class="size-3.5" />
          </button>
        </div>
        <WatchlistCell
          v-for="column in columns"
          :key="column.id"
          role="cell"
          :column="column"
          :instrument-id="row.id"
          :quote="quotes[row.id]"
          :intraday="intraday?.[row.id]"
          :technical="technical?.[row.id]"
          :loading="loading"
        />
      </li>
    </ul>
    <RowMenu
      v-if="menu"
      :key="menu.id"
      :instrument-id="menu.id"
      :name="menu.name"
      :reference="menu.reference"
      :align="menu.align"
      :return-focus="menu.returnFocus"
      @close="menu = null"
    />
  </div>
</template>
