<script setup lang="ts">
import { ArrowDown, ArrowUp, ArrowUpDown } from '@lucide/vue'
import { computed } from 'vue'

import { cn } from '@/ui/cn'
import Tooltip from '@/ui/tooltip/Tooltip'

import { CODE_COLUMN, nextHoldingsSort, type HoldingsSort } from './holdings-sort'

/**
 * A column name that sorts its list, as the watchlist's and the rankings' headers do: the arrow
 * shows the order in force, and every sortable column shows a faint ⇅, full on the header row's
 * hover (the row needs `group/header`; under a 22 rem `@container/list` only on the hover). A click moves along `nextHoldingsSort`.
 */
const props = defineProps<{
  column: string
  label: string
  sort: HoldingsSort | null
  /** What the column is; the hover adds that a click sorts. */
  hint?: string
}>()
const emit = defineEmits<{ sort: [sort: HoldingsSort | null] }>()

const active = computed(() => props.sort?.column === props.column)
/** The code column's button says both: 名稱 is what it reads, the code what it orders by. */
const name = computed(() => (props.column === CODE_COLUMN ? `${props.label}（代號）` : props.label))
const order = computed(() => {
  if (!active.value) return ''
  const asc = props.sort?.direction === 'asc'
  if (props.column === CODE_COLUMN) return asc ? '，目前代號由小到大' : '，目前代號由大到小'
  return asc ? '，目前由小到大' : '，目前由大到小'
})
</script>

<template>
  <Tooltip :text="`${hint ? `${hint}（` : ''}點一下依${name}排序${hint ? '）' : ''}`">
    <button
      type="button"
      :class="
        cn(
          'inline-flex max-w-full items-center gap-0.5 rounded-sm align-top hover:text-foreground',
          active && 'font-medium text-foreground',
        )
      "
      :aria-label="`依${name}排序${order}`"
      @click="emit('sort', nextHoldingsSort(sort, column))"
    >
      <ArrowDown v-if="active && sort?.direction === 'desc'" class="size-3 shrink-0" />
      <ArrowUp v-else-if="active" class="size-3 shrink-0" />
      <ArrowUpDown
        v-else
        aria-hidden="true"
        class="hidden size-3 shrink-0 opacity-50 group-hover/header:block group-hover/header:opacity-100 @[22rem]/list:block"
      />
      <span class="truncate">{{ label }}</span>
    </button>
  </Tooltip>
</template>
