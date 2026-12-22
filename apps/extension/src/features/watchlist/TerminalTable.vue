<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, ref, shallowRef } from 'vue'

import type { IntradayFigures } from '@tickside/core/compute/quote-metrics'
import type { TechnicalSnapshot } from '@tickside/core/compute/technical'
import type { Candle } from '@tickside/core/domain/candle'
import { displayLabel } from '@tickside/core/domain/directory'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf } from '@tickside/core/domain/market'
import type { Quote } from '@tickside/core/domain/quote'
import type { WatchlistSort } from '@/platform/user-data/ui-state-storage'
import { useWatchlist } from '@/stores/watchlist'
import { cn } from '@/ui/cn'
import { toast } from '@/ui/toast/toast'
import Tooltip from '@/ui/tooltip/Tooltip'

import type { ColumnDef } from './columns'
import { nextSort } from './sort'
import { cellText, TERMINAL_COLUMNS } from './terminal-text'
import { useWorkAlias } from './use-work-alias'

// Work mode's watchlist (DESIGN.md 低調模式): the same rows and columns as WatchlistTable, drawn
// as a terminal program's output. Each row shows its made-up name; the row under the pointer (or
// focused) shows the real one. Rows reorder from the keyboard (Alt+arrows) as in WatchlistTable;
// there is no dragging here.

const RowMenu = defineAsyncComponent(() => import('./RowMenu.vue'))

const props = defineProps<{
  items: readonly InstrumentId[]
  columns: readonly ColumnDef[]
  quotes: Partial<Record<InstrumentId, Quote>>
  intraday?: Partial<Record<InstrumentId, Candle[]>>
  technical?: Partial<Record<InstrumentId, TechnicalSnapshot>>
  figures?: Partial<Record<InstrumentId, IntradayFigures>>
  sort: WatchlistSort | null
  loading?: boolean
}>()

const emit = defineEmits<{ open: [id: InstrumentId] }>()

const watchlist = useWatchlist()
const { hiding, aliasOf } = useWorkAlias(() => props.items)

const columns = computed(() =>
  props.columns.map((column) => ({
    ...column,
    terminal: TERMINAL_COLUMNS[column.id] ?? { label: column.id.toUpperCase(), width: 8 },
  })),
)

const rows = computed(() =>
  props.items.map((id) => {
    const quote = props.quotes[id]
    const { name, code } = displayLabel(id, quote?.name)
    const input = {
      id,
      quote,
      intraday: props.intraday?.[id],
      technical: props.technical?.[id],
      figures: props.figures?.[id],
    }
    return {
      id,
      name,
      code,
      alias: aliasOf(id),
      cells: columns.value.map((column) =>
        !quote && props.loading && column.id !== 'sparkline' ? '...' : cellText(column.id, input),
      ),
    }
  }),
)

const menu = shallowRef<{
  id: InstrumentId
  name: string
  reference: { getBoundingClientRect: () => DOMRect }
  returnFocus: HTMLElement | null
} | null>(null)

function openMenuAt(event: MouseEvent, row: { id: InstrumentId; name: string }) {
  const { clientX: x, clientY: y } = event
  menu.value = {
    id: row.id,
    name: row.name,
    reference: { getBoundingClientRect: () => DOMRect.fromRect({ x, y, width: 0, height: 0 }) },
    returnFocus: event.currentTarget as HTMLElement,
  }
}

const table = ref<HTMLElement>()

/** Alt+↑ / Alt+↓ move the focused row, Alt+Home / Alt+End to the top or bottom (WatchlistTable). */
function moveByKey(event: KeyboardEvent, id: InstrumentId, index: number) {
  if (event.target !== event.currentTarget || !event.altKey) return
  const steps: Record<string, number> = {
    ArrowUp: index - 1,
    ArrowDown: index + 1,
    Home: 0,
    End: props.items.length - 1,
  }
  const to = steps[event.key]
  if (to === undefined) return
  event.preventDefault()
  if (props.sort !== null) {
    toast('正依欄位排序，無法調整順序；點欄位名稱直到箭頭消失即可取消')
    return
  }
  if (to < 0 || to >= props.items.length || to === index) return
  watchlist.move(index, to)
  // Chrome drops the focus of a node Vue moves.
  void nextTick(() =>
    table.value?.querySelector<HTMLElement>(`li[data-id="${CSS.escape(id)}"]`)?.focus(),
  )
}

/** Counts are lots for Taiwan and shares for the US: the unit is in the cell's hover. */
const cellTitle = (column: ColumnDef, id: InstrumentId) =>
  column.id === 'volume' || column.id === 'prevVolume'
    ? `${column.label}（${marketOf(id).volumeUnit}）`
    : undefined

const ariaSort = (id: string) =>
  props.sort?.column === id
    ? props.sort.direction === 'asc'
      ? 'ascending'
      : 'descending'
    : undefined

function focusSibling(event: KeyboardEvent, step: -1 | 1) {
  const row = event.currentTarget as HTMLElement
  const next = step < 0 ? row.previousElementSibling : row.nextElementSibling
  if (next instanceof HTMLElement) next.focus()
}

const sortMark = (id: string) =>
  props.sort?.column === id ? (props.sort.direction === 'asc' ? '^' : 'v') : ''
</script>

<template>
  <div ref="table" role="table" aria-label="自選清單" class="overflow-x-auto text-xs leading-5">
    <div role="row" class="flex min-w-max gap-[1ch] px-3 text-subtle-foreground">
      <div role="columnheader" class="min-w-[14ch] flex-1">NAME</div>
      <div
        v-for="column in columns"
        :key="column.id"
        role="columnheader"
        :aria-sort="ariaSort(column.id)"
        class="shrink-0 text-right"
        :style="{ width: `${column.terminal.width}ch` }"
      >
        <Tooltip v-if="column.sortValue" :text="column.label">
          <button
            type="button"
            class="hover:text-foreground"
            :class="sort?.column === column.id && 'text-foreground'"
            @click="watchlist.setSort(nextSort(sort, column.id))"
          >
            {{ sortMark(column.id) }}{{ column.terminal.label }}
          </button>
        </Tooltip>
        <Tooltip v-else :text="column.label">
          <span>{{ column.terminal.label }}</span>
        </Tooltip>
      </div>
    </div>
    <ul>
      <li
        v-for="(row, rowIndex) in rows"
        :key="row.id"
        :data-id="row.id"
        role="row"
        tabindex="0"
        :aria-label="hiding ? row.alias : row.name"
        class="group flex min-w-max cursor-default gap-[1ch] px-3 whitespace-pre hover:bg-accent focus-visible:bg-accent focus-visible:outline-offset-[-2px]"
        @click="emit('open', row.id)"
        @keydown.enter.self="emit('open', row.id)"
        @keydown.up.self.exact.prevent="focusSibling($event, -1)"
        @keydown.down.self.exact.prevent="focusSibling($event, 1)"
        @keydown="moveByKey($event, row.id, rowIndex)"
        @contextmenu.prevent="openMenuAt($event, row)"
      >
        <div role="cell" class="min-w-[14ch] flex-1 truncate">
          <template v-if="hiding">
            <span class="group-hover:hidden group-focus-visible:hidden">{{ row.alias }}</span>
            <span class="hidden group-hover:inline group-focus-visible:inline"
              >{{ row.name }} <span class="text-subtle-foreground">{{ row.code }}</span></span
            >
          </template>
          <template v-else
            >{{ row.name }} <span class="text-subtle-foreground">{{ row.code }}</span></template
          >
        </div>
        <Tooltip
          v-for="(text, index) in row.cells"
          :key="columns[index]!.id"
          :text="cellTitle(columns[index]!, row.id)"
        >
          <div
            role="cell"
            :class="
              cn(
                'shrink-0 text-right',
                (text === '-' || columns[index]!.id === 'sparkline') && 'text-subtle-foreground',
              )
            "
            :style="{ width: `${columns[index]!.terminal.width}ch` }"
          >
            {{ text }}
          </div>
        </Tooltip>
      </li>
    </ul>
    <RowMenu
      v-if="menu"
      :key="menu.id"
      :instrument-id="menu.id"
      :name="hiding ? aliasOf(menu.id) : menu.name"
      :reference="menu.reference"
      align="start"
      :return-focus="menu.returnFocus"
      @close="menu = null"
    />
  </div>
</template>
