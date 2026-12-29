<script setup lang="ts">
import { Check, Plus } from '@lucide/vue'
import { defineAsyncComponent } from 'vue'

import type { Bars } from '@tickside/core/compute/patterns/bars'
import type { PatternMatch } from '@tickside/core/compute/patterns/patterns'
import type { LimitState } from '@tickside/core/compute/quote-metrics'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { useRowActions } from '@/features/market/row-actions'
import { FlagTag } from '@/ui/flag-tag'
import { formatPercent, formatPriceOf, trendClass } from '@/ui/format'
import Tooltip from '@/ui/tooltip/Tooltip'

import MiniChart from './MiniChart.vue'
import type { Bonus } from './screen-view'

/**
 * 選股's results: `QuoteRows`' anatomy and actions (＋ on hover, right-click for another group)
 * with the chart that got it listed in the middle, so taller, and the figures on three lines
 * rather than in columns there is no room for beside a chart.
 */
export interface ChartRow {
  id: InstrumentId
  name: string
  price: number
  changeRatio: number | null
  limit: LimitState
  /** Formatted, with its unit. */
  turnover: string
  /** Of which day, when the price is of another. */
  turnoverHint: string
  bars: Bars | null
  match: PatternMatch | null
  /** 「像 87」. */
  likeness: string
  /** The 加分 conditions, in their order; 「符合 4／5」 and which, for the hover. */
  bonuses: readonly Bonus[]
  bonus: string
  bonusHint: string
  /** What the chart shows, for the hover and screen readers. */
  chartHint: string
  /** 上市 or 上櫃, in a list of both. */
  note?: string
}
const props = defineProps<{ rows: readonly ChartRow[] }>()
const emit = defineEmits<{ open: [id: InstrumentId]; alike: [id: InstrumentId] }>()

const { flags, inGroup, groupName, toggle, menu, openMenuAt, onRowKeydown } = useRowActions(
  () => props.rows,
)
const MembershipContextMenu = defineAsyncComponent(
  () => import('@/features/watchlist/MembershipContextMenu.vue'),
)
const code = (id: InstrumentId) => id.slice(id.indexOf(':') + 1)
</script>

<template>
  <div role="table" aria-label="符合的股票" class="@container/list">
    <ul class="divide-y" role="rowgroup">
      <!-- The first column has room for the longest of its lines (「碰過 12 次 找像它的」,
           「符合 4／5 碰過 12 次」); the rest is the chart's, which is what a likeness is judged by. -->
      <li
        v-for="row in rows"
        :key="row.id"
        v-memo="[row, inGroup.has(row.id), groupName, flags.get(row.id)]"
        role="row"
        tabindex="0"
        :aria-label="row.name"
        class="group grid h-16 cursor-default items-center gap-2 px-3 transition-colors [contain-intrinsic-size:auto_64px] [content-visibility:auto] hover:bg-accent focus-visible:bg-accent focus-visible:outline-offset-[-2px]"
        :class="
          row.bonus && row.likeness
            ? 'grid-cols-[minmax(7rem,1fr)_minmax(0,2fr)_4rem]'
            : 'grid-cols-[minmax(6.5rem,1fr)_minmax(0,2fr)_4rem]'
        "
        @click="emit('open', row.id)"
        @keydown.enter.self="emit('open', row.id)"
        @keydown.self="onRowKeydown($event, row)"
        @contextmenu.prevent="openMenuAt($event, row)"
      >
        <div role="cell" class="relative min-w-0">
          <Tooltip :text="row.name">
            <div class="truncate text-sm font-medium">{{ row.name }}</div>
          </Tooltip>
          <Tooltip :text="flags.get(row.id)?.hint">
            <div
              class="flex h-4 items-center gap-1 overflow-hidden text-2xs whitespace-nowrap text-subtle-foreground"
            >
              {{ code(row.id) }}
              <FlagTag v-if="flags.get(row.id)" :tag="flags.get(row.id)!.primary" />
              <span v-else-if="row.note">{{ row.note }}</span>
              <Check
                v-if="inGroup.has(row.id)"
                class="size-3 shrink-0 text-primary"
                :aria-label="`已在「${groupName}」`"
              />
            </div>
          </Tooltip>
          <!-- All three only fit in a wide list; elsewhere the button takes the place of the likeness,
               which the chart's hint has too. -->
          <div class="relative flex h-4 items-center gap-1.5 text-2xs whitespace-nowrap">
            <Tooltip v-if="row.bonus" :text="row.bonusHint">
              <span class="font-medium">{{ row.bonus }}</span>
            </Tooltip>
            <span
              v-if="row.likeness"
              :class="
                row.bonus
                  ? 'text-muted-foreground @max-[31rem]/list:group-hover:invisible @max-[31rem]/list:group-focus-visible:invisible @max-[31rem]/list:group-has-[button:focus-visible]:invisible'
                  : 'font-medium'
              "
              >{{ row.likeness }}</span
            >
            <button
              v-if="row.bars"
              type="button"
              :aria-label="`用${row.name}最近的走勢再找`"
              class="-my-1 rounded-sm py-1 text-subtle-foreground underline-offset-2 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 hover:text-foreground hover:underline focus-visible:opacity-100"
              :class="
                row.bonus && row.likeness && '@max-[31rem]/list:absolute @max-[31rem]/list:right-0'
              "
              @click.stop="emit('alike', row.id)"
            >
              找像它的
            </button>
          </div>
          <Tooltip
            :text="
              inGroup.has(row.id)
                ? `移出「${groupName}」（右鍵選擇其他群組）`
                : `加入「${groupName}」（右鍵選擇其他群組）`
            "
          >
            <button
              type="button"
              tabindex="-1"
              :aria-label="
                inGroup.has(row.id)
                  ? `把 ${row.name} 移出「${groupName}」`
                  : `把 ${row.name} 加入「${groupName}」`
              "
              class="absolute -top-1.5 right-0 grid size-6 place-items-center rounded-md bg-accent text-subtle-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 hover:bg-background hover:text-foreground"
              @click.stop="toggle(row)"
            >
              <Check v-if="inGroup.has(row.id)" class="size-3.5 text-primary" />
              <Plus v-else class="size-3.5" />
            </button>
          </Tooltip>
        </div>
        <Tooltip :text="row.chartHint">
          <div role="cell" class="h-13 min-w-0">
            <span class="sr-only">{{ row.chartHint }}</span>
            <MiniChart v-if="row.bars" :bars="row.bars" :match="row.match" />
          </div>
        </Tooltip>
        <div role="cell" class="min-w-0 text-right whitespace-nowrap">
          <div class="text-base leading-[18px] font-semibold" :class="trendClass(row.changeRatio)">
            <span
              :class="[
                row.limit === 'limit-up' &&
                  '-mr-1 rounded-sm bg-limit-up px-1 text-limit-up-foreground',
                row.limit === 'limit-down' &&
                  '-mr-1 rounded-sm bg-limit-down px-1 text-limit-down-foreground',
              ]"
              >{{ formatPriceOf(row.id, row.price) }}</span
            >
          </div>
          <div class="text-xs font-medium" :class="trendClass(row.changeRatio)">
            {{ formatPercent(row.changeRatio) }}
          </div>
          <Tooltip :text="row.turnoverHint">
            <div class="text-2xs text-subtle-foreground">{{ row.turnover }}</div>
          </Tooltip>
        </div>
      </li>
    </ul>
    <MembershipContextMenu
      v-if="menu"
      :key="menu.row.id"
      :instrument-id="menu.row.id"
      :label="menu.row.name"
      :reference="menu.reference"
      :return-focus="menu.returnFocus"
      @close="menu = null"
    />
  </div>
</template>
