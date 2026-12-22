<script setup lang="ts">
import { computed, defineAsyncComponent, ref, shallowRef, watch } from 'vue'

import { displayLabel, tileLabel } from '@tickside/core/domain/directory'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { basis } from '@tickside/core/compute/quote-metrics'
import { change, changeRatio, type Quote } from '@tickside/core/domain/quote'
import { PinnedError } from '@/domain/pinned'
import { spotIndexOf } from '@tickside/core/domain/futures'
import { basisLabel } from '@/queries/futures-basis'
import { useMarketPhases } from '@/queries/market-phase'
import { quoteGroupOf, useQuotes } from '@/queries/quotes'
import { useMarketCalendars } from '@/queries/calendars'
import { useTradingFlags } from '@/queries/trading-notices'
import {
  flagsView,
  leadAndTagWidth,
  tagRoomFor,
  type TagRoom,
} from '@/features/watchlist/trading-flags'
import { usePinned } from '@/stores/pinned'
import { extendedView } from '@/ui/extended-hours'
import { FlagTag } from '@/ui/flag-tag'
import { formatChangeOf, formatPercent, formatPriceOf, formatSigned, trendClass } from '@/ui/format'
import {
  endInstrumentDrag,
  instrumentDrag,
  isForeignDrag,
  leftArea,
  startInstrumentDrag,
} from '@/ui/instrument-drag'
import { toast } from '@/ui/toast/toast'
import Tooltip from '@/ui/tooltip/Tooltip'

// Loaded on the first right-click (reka's menu lives in a shared lazy chunk).
const PinnedMenu = defineAsyncComponent(() => import('./PinnedMenu.vue'))

/**
 * Pinned instruments above every section: indices by default, any instrument the user pins.
 * Drag a tile to reorder, or drop a watchlist row on it to pin that row there; right-click (or
 * the menu key) to move or unpin; pin from a row menu or the detail page. An empty strip takes no
 * space, except as a drop target while a row is being dragged.
 */
const emit = defineEmits<{ open: [id: InstrumentId] }>()

const pinned = usePinned()
// US extended hours (ADR 0016) as a fourth line, as in the watchlist.
const { data, errors } = useQuotes(pinned.list, { extended: true })
const phaseOf = useMarketPhases()
// 注意、處置: fetched only while a Taiwan security is pinned (the defaults are indices and futures).
const trading = useTradingFlags(pinned.list)
const calendars = useMarketCalendars()

// A tile's tag by the room its short name leaves (see `leadAndTagWidth`); the status shows
// wherever the tag does not. Static strings so Tailwind generates them; not-sr-only resets
// padding, so it goes on a wrapper, never on the tag.
const TAG_ROOM: Record<TagRoom, { tag: string; phase: string }> = {
  64: {
    tag: 'sr-only @[4rem]/tile:not-sr-only @[4rem]/tile:flex',
    phase: '@[4rem]/tile:hidden',
  },
  72: {
    tag: 'sr-only @[4.5rem]/tile:not-sr-only @[4.5rem]/tile:flex',
    phase: '@[4.5rem]/tile:hidden',
  },
  80: {
    tag: 'sr-only @[5rem]/tile:not-sr-only @[5rem]/tile:flex',
    phase: '@[5rem]/tile:hidden',
  },
  88: {
    tag: 'sr-only @[5.5rem]/tile:not-sr-only @[5.5rem]/tile:flex',
    phase: '@[5.5rem]/tile:hidden',
  },
  96: {
    tag: 'sr-only @[6rem]/tile:not-sr-only @[6rem]/tile:flex',
    phase: '@[6rem]/tile:hidden',
  },
  104: {
    tag: 'sr-only @[6.5rem]/tile:not-sr-only @[6.5rem]/tile:flex',
    phase: '@[6.5rem]/tile:hidden',
  },
  112: {
    tag: 'sr-only @[7rem]/tile:not-sr-only @[7rem]/tile:flex',
    phase: '@[7rem]/tile:hidden',
  },
  120: {
    tag: 'sr-only @[7.5rem]/tile:not-sr-only @[7.5rem]/tile:flex',
    phase: '@[7.5rem]/tile:hidden',
  },
  128: {
    tag: 'sr-only @[8rem]/tile:not-sr-only @[8rem]/tile:flex',
    phase: '@[8rem]/tile:hidden',
  },
  136: {
    tag: 'sr-only @[8.5rem]/tile:not-sr-only @[8.5rem]/tile:flex',
    phase: '@[8.5rem]/tile:hidden',
  },
  144: {
    tag: 'sr-only @[9rem]/tile:not-sr-only @[9rem]/tile:flex',
    phase: '@[9rem]/tile:hidden',
  },
}

function tileFlags(id: InstrumentId, label: string) {
  const view = flagsView(trading.flagsOf.value(id), calendars.value.tse)
  return view && { ...view, room: tagRoomFor(leadAndTagWidth(label, view.primary.text)) }
}

const tiles = computed(() =>
  pinned.list.value.map((id) => {
    const quote = data.value[id]
    return {
      id,
      label: tileLabel(id, quote?.name),
      quote,
      extended: quote ? extendedView(id, quote, new Date()) : null,
      phase: phaseOf.value(id),
      flags: tileFlags(id, tileLabel(id, quote?.name)),
      failed: !quote && errors.value[quoteGroupOf(id)] != null,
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
// A watchlist row over the strip lands in front of this tile index (tiles.length = at the end),
// chosen by which half of the tile the pointer is on.
const insertBefore = ref<number | null>(null)
const rowOver = computed(() => isForeignDrag('pinned'))
watch(rowOver, (over) => over || (insertBefore.value = null))

function onDragStart(event: DragEvent, index: number, tile: { id: InstrumentId; quote?: Quote }) {
  dragFrom.value = index
  // The toast names it as the list does (那斯達克), not by the tile's short label (那指).
  const label = displayLabel(tile.id, tile.quote?.name).name
  startInstrumentDrag(event, { id: tile.id, label, source: 'pinned' })
}

function onDragOver(event: DragEvent, index: number) {
  if (dragFrom.value !== null) {
    event.preventDefault()
    dropAt.value = index
  } else if (rowOver.value) {
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
    insertBefore.value = event.clientX < rect.left + rect.width / 2 ? index : index + 1
  }
}

function onDrop() {
  const drag = instrumentDrag.value
  if (dragFrom.value !== null && dropAt.value !== null) pinned.move(dragFrom.value, dropAt.value)
  else if (drag && rowOver.value) pinRow(drag, insertBefore.value ?? tiles.value.length)
  onDragEnd()
}

function onDragEnd() {
  dragFrom.value = dropAt.value = insertBefore.value = null
  endInstrumentDrag()
}

function pinRow(drag: { id: InstrumentId; label: string }, before: number) {
  const previous = [...pinned.list.value]
  try {
    pinned.pinAt(drag.id, before)
  } catch (error) {
    if (!(error instanceof PinnedError)) throw error
    toast(error.message, { tone: 'warning' })
    return
  }
  if (!previous.includes(drag.id))
    toast(`已釘選${drag.label}`, {
      action: { label: '復原', run: () => pinned.replace(previous) },
    })
}

function dropEdge(index: number) {
  const before = insertBefore.value
  if (before !== null) {
    if (before === index) return 'left'
    return before === tiles.value.length && index === before - 1 ? 'right' : null
  }
  const from = dragFrom.value
  if (from === null || dropAt.value !== index || from === index) return null
  return index > from ? 'right' : 'left'
}

/** Hover text: what the tile leaves out at this width (the change in points), and what it does. */
function tileTitle(tile: {
  id: InstrumentId
  label: string
  quote?: Quote
  extended: { hint: string } | null
  phase: { label: string }
  flags: { hint: string } | null
}) {
  const { id, quote } = tile
  const figures = quote
    ? ` ${formatPriceOf(id, quote.price)} ${formatChangeOf(id, change(quote), quote.prevClose)}（${formatPercent(changeRatio(quote))}）`
    : ''
  const extended = tile.extended ? `\n${tile.extended.hint}` : ''
  const flags = tile.flags ? `\n${tile.flags.hint}` : ''
  return `${tile.label}${figures} · ${tile.phase.label}${basisLine(id, quote)}${extended}${flags}\n點一下開啟 · 拖曳調整順序 · 右鍵更多選項`
}

/**
 * A TAIEX future's basis, when its index is pinned too (no extra request for a hover). Outside
 * the stock session it is only the gap to the close, and is named so.
 */
function basisLine(id: InstrumentId, quote: Quote | undefined): string {
  const spotId = spotIndexOf(id)
  const spot = spotId ? data.value[spotId] : undefined
  const points = quote && spot ? basis(quote, spot) : null
  if (points === null || !spotId) return ''
  const phase = phaseOf.value(spotId)
  // Off the spot session the difference is mostly the futures' move since the close.
  return phase.trading
    ? `\n期現價差 ${formatSigned(points)} 點（${basisLabel(points)}）`
    : `\n對${tileLabel(spotId)}收盤 ${formatSigned(points)} 點（${tileLabel(spotId)}${phase.label}，含收盤後的漲跌）`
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
  <section
    v-if="tiles.length > 0"
    class="@container/strip border-b"
    aria-label="釘選區"
    data-onboarding="tour-pinned"
  >
    <div
      class="grid gap-px bg-border"
      :class="COLUMNS[tiles.length]"
      @dragleave="leftArea($event) && (dropAt = insertBefore = null)"
    >
      <Tooltip v-for="(tile, index) in tiles" :key="tile.id" :text="tileTitle(tile)">
        <button
          type="button"
          draggable="true"
          :class="[
            // Left 12 px keeps the text on the app's left edge; right 8 px leaves the price room.
            '@container/tile relative min-w-0 bg-background py-2 pr-2 pl-3 text-left transition-colors hover:bg-accent',
            dragFrom === index && 'opacity-50',
          ]"
          @dragstart="onDragStart($event, index, tile)"
          @dragover="onDragOver($event, index)"
          @drop.prevent="onDrop"
          @dragend="onDragEnd"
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
            <!-- 注意、處置 takes the market status's place: a narrow tile has room for the name and
               one of them, and the status is the same as the index tiles' (the hover has it).
               Where the name and the tag do not fit (注意累計 in four columns of a popup), the
               status comes back and the tag is left to the hover and screen readers. -->
            <span
              v-if="tile.flags"
              :class="['shrink-0 self-center', TAG_ROOM[tile.flags.room].tag]"
            >
              <FlagTag :tag="tile.flags.primary" />
            </span>
            <span
              class="shrink-0"
              :class="[
                tile.phase.trading ? 'text-muted-foreground' : 'text-subtle-foreground',
                tile.flags && TAG_ROOM[tile.flags.room].phase,
              ]"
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
              <span class="hidden @[36rem]/strip:inline">
                {{ formatChangeOf(tile.id, change(tile.quote), tile.quote.prevClose) }}
              </span>
            </div>
            <!-- US extended hours: the session and its move from the close; the price is in the
               hover (DESIGN.md 美股延長時段). -->
            <div v-if="tile.extended" class="truncate text-2xs text-subtle-foreground">
              {{ tile.extended.session }}
              <span :class="tile.extended.tone">{{ tile.extended.percent }}</span>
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
      </Tooltip>
    </div>
  </section>
  <!-- No tiles: while a row is dragged, a drop target floats over the top of the page instead of
       pushing everything down under the pointer (which moved the row being reordered). -->
  <div v-else-if="rowOver" class="relative h-0">
    <div
      class="absolute inset-x-0 top-0 z-10 grid h-11 place-items-center border-b text-xs text-muted-foreground"
      :class="insertBefore === null ? 'bg-surface-sunken' : 'bg-accent'"
      @dragover.prevent="insertBefore = 0"
      @dragleave="leftArea($event) && (insertBefore = null)"
      @drop.prevent="onDrop"
    >
      拖到這裡釘選
    </div>
  </div>
  <!-- Outside the strip: unpinning the last tile from this menu unmounts the strip, and a menu
       inside it never closed, then reopened at its old spot the next time the strip appeared. -->
  <PinnedMenu
    v-if="menu"
    :key="menu.id"
    :instrument-id="menu.id"
    :label="menu.label"
    :reference="menu.reference"
    :return-focus="menu.returnFocus"
    @close="menu = null"
  />
</template>
