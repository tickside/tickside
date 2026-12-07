<script setup lang="ts">
import { computed, defineAsyncComponent, ref, shallowRef } from 'vue'

import { tileLabel } from '@tickside/core/domain/directory'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { change, changeRatio } from '@tickside/core/domain/quote'
import { useMarketPhases } from '@/queries/market-phase'
import { quoteSourceOf, useQuotes } from '@/queries/quotes'
import { usePinned } from '@/stores/pinned'
import { formatChangeOf, formatPercent, formatPriceOf, trendClass } from '@/ui/format'

// Loaded on the first right-click (reka's menu lives in a shared lazy chunk).
const PinnedMenu = defineAsyncComponent(() => import('./PinnedMenu.vue'))

/**
 * Pinned instruments above every section: indices by default, any instrument the user pins.
 * Drag a tile to reorder; right-click (or the menu key) to move or unpin; pin from a row menu or
 * the detail page. An empty strip takes no space.
 */
const emit = defineEmits<{ open: [id: InstrumentId] }>()

const pinned = usePinned()
const { data, errors } = useQuotes(pinned.list)
const phaseOf = useMarketPhases()

const tiles = computed(() =>
  pinned.list.value.map((id) => {
    const quote = data.value[id]
    return {
      id,
      label: tileLabel(id, quote?.name),
      quote,
      phase: phaseOf.value(id),
      failed: !quote && errors.value[quoteSourceOf(id)] != null,
    }
  }),
)

// Columns by tile count: up to four in one row in the popup, five or six as two rows of three;
// a wide panel (≥ 36rem) fits all in one row. Static strings so Tailwind generates them.
// Four columns need 24rem: the popup's 400 px minus a classic (Windows) scrollbar still makes
// it, while a 380 px side panel would cut 40,963.46 short (checked by `pnpm smoke`).
const COLUMNS: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-2',
  3: 'grid-cols-2 @[21rem]:grid-cols-3',
  4: 'grid-cols-2 @[24rem]:grid-cols-4',
  5: 'grid-cols-2 @[21rem]:grid-cols-3 @[36rem]:grid-cols-5',
  6: 'grid-cols-2 @[21rem]:grid-cols-3 @[36rem]:grid-cols-6',
}

const menu = shallowRef<{
  id: InstrumentId
  label: string
  reference: Element | { getBoundingClientRect: () => DOMRect }
  returnFocus: HTMLElement | null
} | null>(null)

function openMenuAt(event: MouseEvent, tile: { id: InstrumentId; label: string }) {
  const { clientX: x, clientY: y } = event
  menu.value = {
    id: tile.id,
    label: tile.label,
    reference: { getBoundingClientRect: () => DOMRect.fromRect({ x, y, width: 0, height: 0 }) },
    returnFocus: event.currentTarget instanceof HTMLElement ? event.currentTarget : null,
  }
}

// Native drag and drop within the strip, as in the watchlist; the drop side is the tile's left
// or right edge.
const dragFrom = ref<number | null>(null)
const dropAt = ref<number | null>(null)
function onDrop() {
  if (dragFrom.value !== null && dropAt.value !== null) pinned.move(dragFrom.value, dropAt.value)
  dragFrom.value = dropAt.value = null
}
function dropEdge(index: number) {
  const from = dragFrom.value
  if (from === null || dropAt.value !== index || from === index) return null
  return index > from ? 'right' : 'left'
}

function onKeydown(event: KeyboardEvent, tile: { id: InstrumentId; label: string }) {
  if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return
  event.preventDefault()
  const element = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
  if (element)
    menu.value = { id: tile.id, label: tile.label, reference: element, returnFocus: element }
}
</script>

<template>
  <!-- Hairlines between tiles come from the 1px grid gap. -->
  <section v-if="tiles.length > 0" class="@container border-b" aria-label="置頂">
    <div class="grid gap-px bg-border" :class="COLUMNS[tiles.length]">
      <button
        v-for="(tile, index) in tiles"
        :key="tile.id"
        type="button"
        draggable="true"
        :class="[
          // Left 12 px keeps the text on the app's left edge; right 8 px leaves the price room.
          'relative min-w-0 bg-background py-2 pr-2 pl-3 text-left transition-colors hover:bg-accent',
          dragFrom === index && 'opacity-50',
        ]"
        :title="`${tile.label}（拖曳調整順序，右鍵取消置頂）`"
        @dragstart="dragFrom = index"
        @dragover.prevent="dragFrom !== null && (dropAt = index)"
        @drop="onDrop"
        @dragend="dragFrom = dropAt = null"
        @click="emit('open', tile.id)"
        @contextmenu.prevent="openMenuAt($event, tile)"
        @keydown="onKeydown($event, tile)"
      >
        <span
          v-if="dropEdge(index)"
          class="absolute inset-y-0 w-0.5 bg-primary"
          :class="dropEdge(index) === 'left' ? 'left-0' : 'right-0'"
        />
        <div class="flex items-baseline justify-between gap-1 text-2xs">
          <span class="truncate font-medium text-muted-foreground">{{ tile.label }}</span>
          <span
            class="shrink-0"
            :class="tile.phase.trading ? 'text-muted-foreground' : 'text-subtle-foreground'"
          >
            {{ tile.phase.label }}
          </span>
        </div>
        <template v-if="tile.quote">
          <div class="mt-0.5 truncate text-base font-semibold">
            {{ formatPriceOf(tile.id, tile.quote.price) }}
          </div>
          <div class="truncate text-xs" :class="trendClass(change(tile.quote))">
            {{ formatPercent(changeRatio(tile.quote)) }}
            <span class="hidden @[36rem]:inline">
              {{ formatChangeOf(tile.id, change(tile.quote), tile.quote.prevClose) }}
            </span>
          </div>
        </template>
        <div v-else-if="tile.failed" class="mt-0.5 text-sm leading-9 text-subtle-foreground">
          無法取得
        </div>
        <div v-else class="mt-1.5 space-y-2" aria-label="載入中">
          <div
            class="h-3.5 w-16 animate-pulse rounded-sm bg-surface-sunken motion-reduce:animate-none"
          />
          <div
            class="h-2.5 w-10 animate-pulse rounded-sm bg-surface-sunken motion-reduce:animate-none"
          />
        </div>
      </button>
    </div>
    <PinnedMenu
      v-if="menu"
      :key="menu.id"
      :instrument-id="menu.id"
      :label="menu.label"
      :reference="menu.reference"
      :return-focus="menu.returnFocus"
      @close="menu = null"
    />
  </section>
</template>
