<script setup lang="ts">
import { GripVertical, X } from '@lucide/vue'
import { computed, ref } from 'vue'

import type { Candle } from '@/domain/candle'
import type { InstrumentId } from '@/domain/instrument'
import type { Quote } from '@/domain/quote'
import { useWatchlist } from '@/stores/watchlist'
import { cn } from '@/ui/cn'

import type { ColumnDef } from './columns'
import WatchlistCell from './WatchlistCell.vue'

const props = defineProps<{
  items: readonly InstrumentId[]
  columns: readonly ColumnDef[]
  quotes: Partial<Record<InstrumentId, Quote>>
  intraday?: Partial<Record<InstrumentId, Candle[]>>
}>()

const emit = defineEmits<{ open: [id: InstrumentId] }>()

const watchlist = useWatchlist()

// Native drag and drop: no library, ~0 KB. The drop indicator is the row's top or bottom border.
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
  <div class="rounded-md border bg-surface">
    <div class="flex items-center gap-2 border-b py-1 pr-3 pl-1 text-2xs text-subtle-foreground">
      <div class="w-3 shrink-0" />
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
    <ul class="divide-y" @dragleave.self="dropAt = null">
      <li
        v-for="(id, index) in items"
        :key="id"
        draggable="true"
        :class="
          cn(
            'group flex cursor-pointer items-center gap-2 py-1.5 pr-3 pl-1 hover:bg-accent/50',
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
        @click="emit('open', id)"
      >
        <GripVertical
          class="size-3 shrink-0 cursor-grab text-subtle-foreground opacity-0 group-hover:opacity-100"
        />
        <div class="min-w-0 flex-1">
          <div class="truncate text-sm">{{ quotes[id]?.name ?? id }}</div>
          <div class="text-2xs text-subtle-foreground">{{ id.split(':')[1] }}</div>
        </div>
        <WatchlistCell
          v-for="column in columns"
          :key="column.id"
          :column="column"
          :instrument-id="id"
          :quote="quotes[id]"
          :intraday="intraday?.[id]"
        />
        <button
          type="button"
          aria-label="移除"
          class="invisible shrink-0 text-muted-foreground group-hover:visible hover:text-foreground"
          @click.stop="watchlist.remove(id)"
        >
          <X class="size-3.5" />
        </button>
      </li>
    </ul>
  </div>
</template>
