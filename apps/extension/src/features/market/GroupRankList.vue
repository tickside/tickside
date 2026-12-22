<script setup lang="ts">
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight } from '@lucide/vue'
import { computed } from 'vue'

import { cn } from '@/ui/cn'
import { formatPercent, trendClass } from '@/ui/format'
import Skeleton from '@/ui/loading/Skeleton.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import { barWidths, NAME_COLUMN, nextRankSort, type RankedRow, type RankSort } from './rank-view'

/**
 * A ranking of groups (類股〔概念〕〔族群〕): place, name, a diverging bar for the sorted figure, a
 * few change columns and `›` into the group. Headers sort: a number column strongest first, the
 * name in stroke order, a second click flips. Rows are 32 px, like the other group lists.
 */
export interface RankColumn {
  id: string
  label: string
  hint: string
  /** Hidden below 22rem (the list keeps the sorted one in its place). */
  narrow?: boolean
}

const props = defineProps<{
  /** The list's name for assistive technology (「概念強弱排行」). */
  label: string
  nameLabel: string
  columns: readonly RankColumn[]
  rows: readonly RankedRow[]
  sort: RankSort
  /** Where the bar appears: 22rem with two columns, 32rem with three. */
  barFrom: '22rem' | '32rem'
  rankHint: string
  /** The row's hover when it has no figures (missing from the answer). */
  missingHint: string
  /** A short tag after the name, e.g. an industry's place in the chain. */
  tagOf?: (key: string) => string
  /** The row's name as written, when the list shortens it. */
  titleOf?: (key: string) => string
}>()
const emit = defineEmits<{ select: [key: string]; sort: [sort: RankSort] }>()

const barColumn = computed(() =>
  props.sort.column === NAME_COLUMN ? (props.columns[0]?.id ?? '') : props.sort.column,
)
const bars = computed(() => barWidths(props.rows, barColumn.value))
const barValue = (row: RankedRow) =>
  row.item.missing ? null : (row.item.values[barColumn.value] ?? null)

// Static strings, as Tailwind needs to see them whole.
const BAR_CLASS = {
  '22rem': 'hidden @[22rem]/rank:flex',
  '32rem': 'hidden @[32rem]/rank:flex',
} as const
const narrowClass = (column: RankColumn) => (column.narrow ? 'hidden @[22rem]/rank:block' : '')

function sortLabel(id: string, label: string): string {
  if (props.sort.column !== id) return `依${label}排序`
  if (id === NAME_COLUMN)
    return `依${label}排序，目前${props.sort.direction === 'asc' ? '依筆畫' : '依筆畫反向'}`
  return `依${label}排序，目前${props.sort.direction === 'desc' ? '由強到弱' : '由弱到強'}`
}

const headerButton = (active: boolean) =>
  cn(
    'inline-flex items-center gap-0.5 rounded-sm align-top hover:text-foreground',
    active && 'font-medium text-foreground',
  )
</script>

<template>
  <div class="@container/rank">
    <div
      class="group/header sticky top-[var(--page-header-height,0px)] z-[1] flex h-6 items-center gap-2 border-y bg-background px-3 text-2xs text-subtle-foreground"
    >
      <Tooltip :text="rankHint">
        <span class="w-5 shrink-0" />
      </Tooltip>
      <span class="min-w-0 flex-1">
        <Tooltip :text="`依${nameLabel}的筆畫排序`">
          <button
            type="button"
            :class="headerButton(sort.column === NAME_COLUMN)"
            :aria-label="sortLabel(NAME_COLUMN, nameLabel)"
            @click="emit('sort', nextRankSort(sort, NAME_COLUMN))"
          >
            <ArrowDown
              v-if="sort.column === NAME_COLUMN && sort.direction === 'desc'"
              class="size-3"
            />
            <ArrowUp v-else-if="sort.column === NAME_COLUMN" class="size-3" />
            <ArrowUpDown
              v-else
              aria-hidden="true"
              class="hidden size-3 opacity-50 group-hover/header:block group-hover/header:opacity-100 @[22rem]/rank:block"
            />
            {{ nameLabel }}
          </button>
        </Tooltip>
      </span>
      <span
        :class="cn('w-16 shrink-0 @[32rem]/rank:w-24', BAR_CLASS[barFrom])"
        aria-hidden="true"
      />
      <span
        v-for="column in columns"
        :key="column.id"
        :class="cn('w-14 shrink-0 text-right', narrowClass(column))"
      >
        <Tooltip :text="`${column.hint}（點一下排序）`">
          <button
            type="button"
            :class="headerButton(sort.column === column.id)"
            :aria-label="sortLabel(column.id, column.label)"
            @click="emit('sort', nextRankSort(sort, column.id))"
          >
            <ArrowDown
              v-if="sort.column === column.id && sort.direction === 'desc'"
              class="size-3"
            />
            <ArrowUp v-else-if="sort.column === column.id" class="size-3" />
            <ArrowUpDown
              v-else
              aria-hidden="true"
              class="hidden size-3 opacity-50 group-hover/header:block group-hover/header:opacity-100 @[22rem]/rank:block"
            />
            {{ column.label }}
          </button>
        </Tooltip>
      </span>
      <span class="w-3.5 shrink-0" />
    </div>
    <ul :aria-label="label" class="divide-y border-b">
      <li v-for="row in rows" :key="row.item.key">
        <Tooltip
          :text="
            row.item.missing
              ? `${titleOf?.(row.item.key) ?? row.item.name}：${missingHint}`
              : (titleOf?.(row.item.key) ?? row.item.name)
          "
        >
          <button
            type="button"
            class="flex h-8 w-full items-center gap-2 px-3 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-offset-[-2px]"
            @click="emit('select', row.item.key)"
          >
            <Tooltip :text="rankHint">
              <span class="w-5 shrink-0 text-right text-2xs text-subtle-foreground">
                <template v-if="row.rank !== null"
                  ><span class="sr-only">第</span>{{ row.rank
                  }}<span class="sr-only">名</span></template
                >
              </span>
            </Tooltip>
            <span class="flex min-w-0 flex-1 items-baseline gap-1.5">
              <span
                class="truncate text-sm"
                :class="row.item.missing ? 'text-muted-foreground' : undefined"
                >{{ row.item.name }}</span
              >
              <span v-if="tagOf?.(row.item.key)" class="shrink-0 text-2xs text-subtle-foreground">{{
                tagOf(row.item.key)
              }}</span>
            </span>
            <!-- Diverging bar around the zero line, as the sector list: gains right, losses left. -->
            <span
              :class="
                cn('relative h-5 w-16 shrink-0 items-center @[32rem]/rank:w-24', BAR_CLASS[barFrom])
              "
              aria-hidden="true"
            >
              <span class="absolute inset-y-0 left-1/2 w-px bg-border" />
              <span
                v-if="barValue(row) !== null"
                class="absolute h-2.5 rounded-xs"
                :class="barValue(row)! >= 0 ? 'left-1/2 bg-up' : 'right-1/2 bg-down'"
                :style="{ width: bars.get(row.item.key) }"
              />
            </span>
            <span
              v-for="column in columns"
              :key="column.id"
              :class="
                cn(
                  'w-14 shrink-0 text-right text-xs',
                  sort.column === column.id && 'font-medium',
                  narrowClass(column),
                )
              "
            >
              <span class="sr-only">{{ column.label }}</span>
              <Skeleton
                v-if="row.item.pending && row.item.values[column.id] === null"
                class="ml-auto h-3 w-10"
              />
              <span
                v-else-if="row.item.missing || row.item.values[column.id] == null"
                class="text-subtle-foreground"
                >—</span
              >
              <span v-else :class="trendClass(row.item.values[column.id])">{{
                formatPercent(row.item.values[column.id])
              }}</span>
            </span>
            <ChevronRight class="size-3.5 shrink-0 text-subtle-foreground" aria-hidden="true" />
          </button>
        </Tooltip>
      </li>
    </ul>
  </div>
</template>
