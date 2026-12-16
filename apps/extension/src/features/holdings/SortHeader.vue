<script setup lang="ts">
import { ArrowDown, ArrowUp, ArrowUpDown } from '@lucide/vue'
import { computed } from 'vue'

import { cn } from '@/ui/cn'

import { CODE_COLUMN, nextHoldingsSort, type HoldingsSort } from './holdings-sort'

/**
 * A column name that sorts its list, as the watchlist's and the rankings' headers do: the arrow
 * shows the order in force, and the header row's hover shows ⇅ on every sortable column (the
 * row needs `group/header`). A click moves along `nextHoldingsSort`.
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
  <button
    type="button"
    :class="
      cn(
        'inline-flex max-w-full items-center gap-0.5 rounded-sm align-top hover:text-foreground',
        active && 'font-medium text-foreground',
      )
    "
    :title="`${hint ? `${hint}（` : ''}點一下依${name}排序${hint ? '）' : ''}`"
    :aria-label="`依${name}排序${order}`"
    @click="emit('sort', nextHoldingsSort(sort, column))"
  >
    <ArrowDown v-if="active && sort?.direction === 'desc'" class="size-3 shrink-0" />
    <ArrowUp v-else-if="active" class="size-3 shrink-0" />
    <ArrowUpDown
      v-else
      aria-hidden="true"
      class="hidden size-3 shrink-0 group-hover/header:block"
    />
    <span class="truncate">{{ label }}</span>
  </button>
</template>
