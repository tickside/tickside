<script setup lang="ts">
import { ArrowDown, ArrowUp, ArrowUpDown, Bell, Ellipsis } from '@lucide/vue'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, defineAsyncComponent, nextTick, ref, shallowRef, watch } from 'vue'

import type { TechnicalSnapshot } from '@tickside/core/compute/technical'
import type { Candle } from '@tickside/core/domain/candle'
import { displayLabel } from '@tickside/core/domain/directory'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'
import type { WatchlistSort } from '@/platform/user-data/ui-state-storage'
import type { IntradayFigures } from '@tickside/core/compute/quote-metrics'
import { useMarketPhases } from '@/queries/market-phase'
import { useAlerts } from '@/stores/alerts'
import { useWatchlist } from '@/stores/watchlist'
import { cn } from '@/ui/cn'
import { extendedView } from '@/ui/extended-hours'
import { FlagTag } from '@/ui/flag-tag'
import { toast } from '@/ui/toast/toast'
import {
  endInstrumentDrag,
  instrumentDrag,
  isForeignDrag,
  leftArea,
  startInstrumentDrag,
} from '@/ui/instrument-drag'
import Tooltip from '@/ui/tooltip/Tooltip'

import type { ColumnDef } from './columns'
import { dropIntoGroup } from './actions'
import { nextSort } from './sort'
import {
  glyphWidth,
  leadAndTagWidth,
  tagRoomFor,
  type FlagsView,
  type TagRoom,
} from './trading-flags'
import WatchlistCell from './WatchlistCell.vue'

// Loaded on the first right-click or ⋯ (reka's menu is already in a shared lazy chunk).
const RowMenu = defineAsyncComponent(() => import('./RowMenu.vue'))

const props = defineProps<{
  items: readonly InstrumentId[]
  columns: readonly ColumnDef[]
  quotes: Partial<Record<InstrumentId, Quote>>
  intraday?: Partial<Record<InstrumentId, Candle[]>>
  technical?: Partial<Record<InstrumentId, TechnicalSnapshot>>
  figures?: Partial<Record<InstrumentId, IntradayFigures>>
  /** The 盤中 statistics are still loading (their cells show a skeleton). */
  figuresLoading?: boolean
  /**
   * Active header sort; while set, `items` is in display order and rows cannot be reordered
   * (they can still be dragged onto the pinned strip, and a dropped tile goes to the end).
   */
  sort: WatchlistSort | null
  /** Quotes are still loading: cells without one show a skeleton instead of a dash. */
  loading?: boolean
  /** 注意、處置 of the securities that have one. */
  flags?: Partial<Record<InstrumentId, FlagsView>>
}>()

const emit = defineEmits<{ open: [id: InstrumentId] }>()

const watchlist = useWatchlist()
const alerts = useAlerts()
const phaseOf = useMarketPhases()
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })

const rows = computed(() =>
  props.items.map((id) => {
    const quote = props.quotes[id]
    // A US row with an extended-hours trade (ADR 0016) shows its session instead of a status.
    const extended = quote ? extendedView(id, quote, now.value) : null
    const phase = phaseOf.value(id)
    return {
      id,
      ...displayLabel(id, quote?.name),
      // Only off-session markets are labelled; a trading row needs no badge.
      status: phase.trading ? null : phase.label,
      extended,
    }
  }),
)

/** A row's notices for its hover, ending with the status a narrow cell hides beside the tag. */
function flagHint(row: { id: InstrumentId; status: string | null }): string | undefined {
  const hint = props.flags?.[row.id]?.hint
  return hint && row.status ? `${hint}\n${row.status}` : hint
}

// The tag's wrapper by the width it needs (see `leadAndTagWidth`); static strings for Tailwind.
// not-sr-only resets padding, so it goes on the wrapper, never on the tag.
const TAG_ROOM: Record<TagRoom, string> = {
  64: 'sr-only @[4rem]/name:not-sr-only @[4rem]/name:flex',
  72: 'sr-only @[4.5rem]/name:not-sr-only @[4.5rem]/name:flex',
  80: 'sr-only @[5rem]/name:not-sr-only @[5rem]/name:flex',
  88: 'sr-only @[5.5rem]/name:not-sr-only @[5.5rem]/name:flex',
  96: 'sr-only @[6rem]/name:not-sr-only @[6rem]/name:flex',
  104: 'sr-only @[6.5rem]/name:not-sr-only @[6.5rem]/name:flex',
  112: 'sr-only @[7rem]/name:not-sr-only @[7rem]/name:flex',
  120: 'sr-only @[7.5rem]/name:not-sr-only @[7.5rem]/name:flex',
  128: 'sr-only @[8rem]/name:not-sr-only @[8rem]/name:flex',
  136: 'sr-only @[8.5rem]/name:not-sr-only @[8.5rem]/name:flex',
  144: 'sr-only @[9rem]/name:not-sr-only @[9rem]/name:flex',
}

const statusRoom = (code: string, tag: string, status: string) =>
  TAG_ROOM[tagRoomFor(leadAndTagWidth(code, tag, 6) + 6 + glyphWidth(status))]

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
/**
 * Alt+↑ / Alt+↓ move the focused row one step, Alt+Home / Alt+End to the top or bottom (as on the
 * group's management page); focus goes with it. Not while a header sort orders the rows.
 */
function moveByKey(event: KeyboardEvent, id: InstrumentId, index: number): boolean {
  const steps: Record<string, number> = {
    ArrowUp: index - 1,
    ArrowDown: index + 1,
    Home: 0,
    End: props.items.length - 1,
  }
  const to = event.altKey ? steps[event.key] : undefined
  if (to === undefined) return false
  event.preventDefault()
  if (props.sort !== null) {
    toast('正依欄位排序，無法調整順序；點欄位名稱直到箭頭消失即可取消')
    return true
  }
  if (to < 0 || to >= props.items.length || to === index) return true
  watchlist.move(index, to)
  // Chrome drops the focus of a node Vue moves.
  void nextTick(() =>
    table.value?.querySelector<HTMLElement>(`li[data-id="${CSS.escape(id)}"]`)?.focus(),
  )
  return true
}

function onRowKeydown(
  event: KeyboardEvent,
  row: { id: InstrumentId; name: string },
  index: number,
) {
  if (event.target !== event.currentTarget) return
  if (moveByKey(event, row.id, index)) return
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
// Rows also drag onto the pinned strip, and pinned tiles drop here (src/ui/instrument-drag.ts).
const dragFrom = ref<number | null>(null)
const dropAt = ref<number | null>(null)
// A pinned tile over the list lands in front of this row index (items.length = at the end),
// chosen by which half of the row the pointer is on.
const insertBefore = ref<number | null>(null)
const tileOver = computed(() => isForeignDrag('watchlist'))
watch(tileOver, (over) => over || (insertBefore.value = null))

function onDragStart(event: DragEvent, index: number, row: { id: InstrumentId; name: string }) {
  dragFrom.value = index
  startInstrumentDrag(event, { id: row.id, label: row.name, source: 'watchlist' })
}

function onDragOver(event: DragEvent, index: number) {
  if (dragFrom.value !== null) {
    if (props.sort !== null) return
    event.preventDefault()
    dropAt.value = index
  } else if (tileOver.value) {
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
    insertBefore.value = event.clientY < rect.top + rect.height / 2 ? index : index + 1
  }
}

function onDrop() {
  const drag = instrumentDrag.value
  if (dragFrom.value !== null && dropAt.value !== null) watchlist.move(dragFrom.value, dropAt.value)
  else if (drag && tileOver.value)
    dropIntoGroup(
      drag.id,
      drag.label,
      props.sort === null ? (insertBefore.value ?? props.items.length) : null,
    )
  onDragEnd()
}

function onDragEnd() {
  dragFrom.value = null
  dropAt.value = null
  insertBefore.value = null
  endInstrumentDrag()
}

// Columns that do not fit scroll sideways inside the table, under a name column that stays put;
// the page around it never scrolls sideways. The header scrolls with the rows but sticks to the
// top on its own, so it sits outside the rows' scroller (a scroller would also catch its `top`).
// Each follows the other: Tab onto a sort button out of view scrolls the header.
const table = ref<HTMLElement>()
const header = ref<HTMLElement>()
const body = ref<HTMLElement>()
const scrolled = ref(false)
function syncScroll(event: Event) {
  const left = (event.currentTarget as HTMLElement).scrollLeft
  for (const scroller of [header.value, body.value])
    if (scroller && scroller.scrollLeft !== left) scroller.scrollLeft = left
  scrolled.value = left > 0
}

/**
 * The name cell, in the header and in every row: it reaches over the row's left padding so it
 * covers the columns sliding under it, and keeps 5rem for the name when the columns do not fit
 * (every preset view still fits 320 px beside a classic 15 px scrollbar).
 * Its edge shows only while the columns are scrolled.
 */
const nameCell = computed(() =>
  cn(
    'sticky left-0 z-[1] -ml-3 flex min-w-23 flex-1 items-center self-stretch bg-background pl-3 transition-colors',
    scrolled.value && 'after:absolute after:inset-y-0 after:right-0 after:w-px after:bg-border',
  ),
)

const indicator = computed(() => {
  const before = insertBefore.value
  if (before !== null && props.sort === null) {
    if (before < props.items.length) return { index: before, edge: 'top' }
    return { index: props.items.length - 1, edge: 'bottom' }
  }
  const from = dragFrom.value
  const to = dropAt.value
  if (from === null || to === null || from === to) return null
  return { index: to, edge: to > from ? 'bottom' : 'top' }
})
</script>

<template>
  <div ref="table" role="table" aria-label="自選清單" class="@container">
    <div
      ref="header"
      class="sticky top-[var(--page-header-height,0px)] z-[1] overflow-x-hidden"
      @scroll.passive="syncScroll"
    >
      <div
        role="row"
        class="group/header flex h-6 min-w-max items-center gap-2 border-y bg-background px-3 text-2xs text-subtle-foreground"
      >
        <div role="columnheader" :class="nameCell">名稱</div>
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
          <Tooltip
            v-if="column.sortValue"
            :text="column.hint ? `${column.hint}（點一下排序）` : `依${column.label}排序`"
          >
            <button
              type="button"
              :class="
                cn(
                  'inline-flex items-center gap-0.5 rounded-sm align-top hover:text-foreground',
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
              <!-- Unsorted: a faint ⇅ on every sortable column, full on the header row's hover; a
                 narrow table keeps it for the hover only (DESIGN.md 提示與可發現性). -->
              <ArrowUpDown
                v-else
                aria-hidden="true"
                class="hidden size-3 opacity-50 group-hover/header:block group-hover/header:opacity-100 @[22rem]:block"
              />
              {{ column.label }}
            </button>
          </Tooltip>
          <template v-else>{{ column.label }}</template>
        </div>
      </div>
    </div>
    <div
      ref="body"
      class="relative isolate [scrollbar-width:thin] overflow-x-auto"
      @scroll.passive="syncScroll"
    >
      <ul class="divide-y" @dragleave="leftArea($event) && (dropAt = insertBefore = null)">
        <li
          v-for="(row, index) in rows"
          :key="row.id"
          :data-id="row.id"
          role="row"
          draggable="true"
          tabindex="0"
          :aria-label="row.name"
          :class="
            cn(
              'group flex h-11 min-w-max cursor-default items-center gap-2 px-3 transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-offset-[-2px]',
              dragFrom === index && 'opacity-40',
              indicator?.index === index &&
                indicator.edge === 'top' &&
                'shadow-[inset_0_2px_0_var(--ring)]',
              indicator?.index === index &&
                indicator.edge === 'bottom' &&
                'shadow-[inset_0_-2px_0_var(--ring)]',
            )
          "
          @dragstart="onDragStart($event, index, row)"
          @dragover="onDragOver($event, index)"
          @drop.prevent="onDrop"
          @dragend="onDragEnd"
          @click="emit('open', row.id)"
          @keydown.enter.self="emit('open', row.id)"
          @keydown.up.self.exact.prevent="focusSibling($event, -1)"
          @keydown.down.self.exact.prevent="focusSibling($event, 1)"
          @keydown="onRowKeydown($event, row, index)"
          @contextmenu.prevent="openMenuAt($event, row)"
        >
          <!-- The ⋯ overlays the end of the name cell on hover or focus: it takes no width at rest
             and never covers the figures. -->
          <div
            role="cell"
            :class="
              cn(
                '@container/name',
                nameCell,
                'group-hover:bg-accent group-focus-visible:bg-accent',
                indicator?.index === index &&
                  indicator.edge === 'top' &&
                  'shadow-[inset_0_2px_0_var(--ring)]',
                indicator?.index === index &&
                  indicator.edge === 'bottom' &&
                  'shadow-[inset_0_-2px_0_var(--ring)]',
              )
            "
          >
            <div class="min-w-0 flex-1">
              <div class="truncate text-sm font-medium">{{ row.name }}</div>
              <Tooltip :text="row.extended?.hint ?? flagHint(row)">
                <div
                  class="flex gap-1.5 overflow-hidden text-2xs whitespace-nowrap text-subtle-foreground"
                >
                  <!-- Beside an extended trade the code gives way first in a narrow name cell: the
                   name above still says which stock it is. -->
                  <span :class="row.extended && 'sr-only @[7.5rem]/name:not-sr-only'">{{
                    row.code
                  }}</span>
                  <!-- 注意、處置 right after the code, ahead of the status. One tag fits: a
                   disposition outranks attention; the hover and the detail page's header
                   have every notice. -->
                  <!-- Where the code and the tag do not both fit (a six-character code beside
                   注意累計 in a 320 px panel), the tag gives way, never the code; the line's
                   hover keeps it. -->
                  <span
                    v-if="flags?.[row.id]"
                    class="shrink-0"
                    :class="
                      TAG_ROOM[
                        tagRoomFor(leadAndTagWidth(row.code, flags[row.id]!.primary.text, 6))
                      ]
                    "
                  >
                    <Tooltip :text="flagHint(row)">
                      <FlagTag :tag="flags[row.id]!.primary" />
                    </Tooltip>
                  </span>
                  <!-- Beside a tag, the status shows only where the code, the tag and the status all
                   fit (a 320 px panel has room for the first two); the tag's hover ends with it.
                   The inner span keeps it on one line: not-sr-only resets white-space. -->
                  <span
                    v-if="row.status && !row.extended"
                    :class="
                      flags?.[row.id] &&
                      statusRoom(row.code, flags[row.id]!.primary.text, row.status)
                    "
                    ><span class="whitespace-nowrap">{{ row.status }}</span></span
                  >
                  <!-- Beside an extended trade in a narrow name cell the bell gives way too: the
                   move is what the line is for. On a wrapper: not-sr-only resets width and height,
                   which would draw the icon at its own 24 px. -->
                  <span
                    v-if="alerts.watched.value.has(row.id)"
                    :class="
                      cn(
                        'shrink-0 self-center',
                        row.extended && 'sr-only @[7.5rem]/name:not-sr-only',
                      )
                    "
                  >
                    <Bell class="size-3 text-primary" aria-label="有提醒" />
                  </span>
                  <!-- US extended hours (ADR 0016): the session the trade fell in (it stands in for
                   the market status), its price and the move from the close in the price column,
                   a step below the regular figures. The price needs a 9.5rem name cell; the
                   line's hover text always has it. -->
                  <span v-if="row.extended" class="flex gap-1">
                    <!-- Below 5rem (a 380 px panel with extra columns) only the move fits; the
                     session stays for screen readers and in the hover text. -->
                    <span class="sr-only @[5rem]/name:not-sr-only">{{ row.extended.session }}</span>
                    <span class="sr-only text-muted-foreground @[9.5rem]/name:not-sr-only">{{
                      row.extended.price
                    }}</span>
                    <span :class="row.extended.tone">{{ row.extended.percent }}</span>
                  </span>
                </div>
              </Tooltip>
            </div>
            <Tooltip :text="`${row.name} 的選項`">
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
            </Tooltip>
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
            :figures="figures?.[row.id]"
            :loading="loading"
            :figures-loading="figuresLoading"
          />
        </li>
      </ul>
    </div>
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
