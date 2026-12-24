<script setup lang="ts">
import { Check, Plus } from '@lucide/vue'
import { computed, defineAsyncComponent, shallowRef } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { addToGroup, removeFromGroup } from '@/features/watchlist/actions'
import {
  flagsView,
  leadAndTagWidth,
  tagRoomFor,
  type FlagsView,
  type TagRoom,
} from '@/features/watchlist/trading-flags'
import { useMarketCalendars } from '@/queries/calendars'
import { useTradingFlags } from '@/queries/trading-notices'
import { useWatchlist } from '@/stores/watchlist'
import { cn } from '@/ui/cn'
import { FlagTag } from '@/ui/flag-tag'
import { formatChangeOf, formatPercent, formatPriceOf, trendClass } from '@/ui/format'
import Tooltip from '@/ui/tooltip/Tooltip'

export interface QuoteRow {
  id: InstrumentId
  name: string
  price: number | null
  change: number | null
  changeRatio: number | null
  limitUp?: boolean
  limitDown?: boolean
  /** Hit the limit earlier today and has since left it (漲停打開／跌停打開). */
  limitUpOpened?: boolean
  limitDownOpened?: boolean
  /** The source's place in a ranking; numbered lists otherwise count the rows. */
  rank?: number | null
  /** Short note after the code, e.g. the market in a list mixing 上市 and 上櫃. */
  note?: string
  /** Value of the optional extra column, already formatted. */
  extra?: string
}

/**
 * Market lists (rankings, sector constituents) in the watchlist's row anatomy: name and code,
 * price, change, one optional extra column. Hover or focus shows ＋, which adds the stock to (or
 * removes it from) the current group; a right-click on the row opens the membership menu to
 * pick another group, which then becomes the current one. 注意、處置 tags follow the code, as in
 * the watchlist (one list a day, shared with every other screen).
 */
const props = defineProps<{
  rows: readonly QuoteRow[]
  extraLabel?: string
  numbered?: boolean
  /** What the price is, when it is not the current one: the day it closed at. */
  priceLabel?: string
}>()
const emit = defineEmits<{ open: [id: InstrumentId] }>()

const trading = useTradingFlags(() => props.rows.map((row) => row.id))
const calendars = useMarketCalendars()
const flags = computed(() => {
  const result = new Map<InstrumentId, FlagsView>()
  for (const row of props.rows) {
    const view = flagsView(trading.flagsOf.value(row.id), calendars.value.tse)
    if (view) result.set(row.id, view)
  }
  return result
})

const watchlist = useWatchlist()
const inGroup = computed(() => new Set(watchlist.activeGroup.value?.items ?? []))

const activeId = computed(() => watchlist.activeGroup.value?.id)
const groupName = computed(() => watchlist.activeGroup.value?.name ?? '自選')
function toggle(row: QuoteRow) {
  const groupId = activeId.value
  if (!groupId) return
  if (inGroup.value.has(row.id)) removeFromGroup(row.id, groupId, row.name)
  else addToGroup(row.id, groupId, row.name)
}

// Loaded on the first right-click.
const MembershipContextMenu = defineAsyncComponent(
  () => import('@/features/watchlist/MembershipContextMenu.vue'),
)
const menu = shallowRef<{
  row: QuoteRow
  reference: Element | { getBoundingClientRect: () => DOMRect }
  returnFocus: HTMLElement | null
} | null>(null)

function openMenuAt(event: MouseEvent, row: QuoteRow) {
  const { clientX: x, clientY: y } = event
  const target = event.currentTarget
  menu.value = {
    row,
    reference: { getBoundingClientRect: () => DOMRect.fromRect({ x, y, width: 0, height: 0 }) },
    returnFocus: target instanceof HTMLElement ? target : null,
  }
}

function onRowKeydown(event: KeyboardEvent, row: QuoteRow) {
  if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return
  event.preventDefault()
  const element = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
  if (element) menu.value = { row, reference: element, returnFocus: element }
}

/**
 * 漲停打開／跌停打開: touched the limit today, trading off it now. The price gets an outline in the
 * limit's colour (a held limit is the filled inverse), and the code line names it when there is
 * room.
 */
function opened(row: QuoteRow) {
  if (row.limitUpOpened && !row.limitUp)
    return {
      label: '漲停打開',
      tone: 'text-up',
      ring: 'ring-up',
      hint: '今天曾經漲停，現在已經打開',
    }
  if (row.limitDownOpened && !row.limitDown)
    return {
      label: '跌停打開',
      tone: 'text-down',
      ring: 'ring-down',
      hint: '今天曾經跌停，現在已經打開',
    }
  return null
}

const code = (id: InstrumentId) => id.slice(id.indexOf(':') + 1)

// Where the code and a tag do not both fit in the name cell, the tag gives way (screen readers and
// the code line's hover keep it). On a wrapper: not-sr-only resets padding, which would squeeze
// the tag itself. Static strings, so Tailwind generates them.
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
const tagRoom = (id: InstrumentId, text: string) =>
  TAG_ROOM[tagRoomFor(leadAndTagWidth(code(id), text))]
const previousClose = (row: QuoteRow) =>
  row.price !== null && row.change !== null ? row.price - row.change : (row.price ?? 0)
</script>

<template>
  <div role="table" class="@container/list">
    <div
      role="row"
      class="sticky top-[var(--page-header-height,0px)] z-[1] flex h-6 items-center gap-2 border-y bg-background px-3 text-2xs text-subtle-foreground"
    >
      <div v-if="numbered" class="w-5 shrink-0" />
      <div role="columnheader" class="min-w-0 flex-1">名稱</div>
      <div role="columnheader" class="w-16 shrink-0 text-right @[22rem]/list:w-20">
        {{ priceLabel ?? '成交' }}
      </div>
      <div role="columnheader" class="w-16 shrink-0 text-right">漲跌</div>
      <div v-if="extraLabel" role="columnheader" class="w-16 shrink-0 text-right">
        {{ extraLabel }}
      </div>
    </div>
    <ul class="divide-y">
      <li
        v-for="(row, index) in props.rows"
        :key="row.id"
        role="row"
        tabindex="0"
        :aria-label="row.name"
        class="group flex h-11 cursor-default items-center gap-2 px-3 transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-offset-[-2px]"
        @click="emit('open', row.id)"
        @keydown.enter.self="emit('open', row.id)"
        @keydown="onRowKeydown($event, row)"
        @contextmenu.prevent="openMenuAt($event, row)"
      >
        <div
          v-if="numbered"
          role="cell"
          class="w-5 shrink-0 text-right text-2xs text-subtle-foreground"
        >
          {{ row.rank ?? index + 1 }}
        </div>
        <div role="cell" class="@container/name relative min-w-0 flex-1">
          <div class="truncate text-sm font-medium">{{ row.name }}</div>
          <Tooltip :text="flags.get(row.id)?.hint">
            <div
              class="flex items-center gap-1 overflow-hidden text-2xs whitespace-nowrap text-subtle-foreground"
            >
              {{ code(row.id) }}
              <!-- 注意、處置 right after the code, as in the watchlist: one tag, the hover has all.
                 Where the code and the tag do not both fit (a 320 px ranking), the tag gives way
                 and the code stays: a truncated name (元大…) needs it. -->
              <span
                v-if="flags.get(row.id)"
                class="shrink-0"
                :class="tagRoom(row.id, flags.get(row.id)!.primary.text)"
              >
                <Tooltip :text="flags.get(row.id)!.hint">
                  <FlagTag :tag="flags.get(row.id)!.primary" />
                </Tooltip>
              </span>
              <!-- Words need room; below 22rem (32rem beside a tag) the price's outline and its
                 title carry it. -->
              <span
                v-if="opened(row)"
                :class="[
                  'hidden',
                  flags.has(row.id) ? '@[32rem]/list:inline' : '@[22rem]/list:inline',
                  opened(row)!.tone,
                ]"
                >{{ opened(row)!.label }}</span
              >
              <!-- The market note is the first to go: beside a tag or an opened limit it needs a
                 wide panel. -->
              <span
                v-if="row.note"
                :class="
                  cn(
                    'hidden min-w-0 truncate',
                    opened(row) || flags.has(row.id)
                      ? '@[32rem]/list:block'
                      : '@[22rem]/list:block',
                  )
                "
                >{{ row.note }}</span
              >
              <!-- Already in the current group: visible at a glance, not only on hover. -->
              <Check
                v-if="inGroup.has(row.id)"
                class="size-3 text-primary"
                :aria-label="`已在「${groupName}」`"
              />
            </div>
          </Tooltip>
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
              class="absolute top-1/2 right-0 grid size-6 -translate-y-1/2 place-items-center rounded-md bg-accent text-subtle-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 hover:bg-background hover:text-foreground"
              @click.stop="toggle(row)"
            >
              <Check v-if="inGroup.has(row.id)" class="size-3.5 text-primary" />
              <Plus v-else class="size-3.5" />
            </button>
          </Tooltip>
        </div>
        <div role="cell" class="w-16 shrink-0 text-right @[22rem]/list:w-20">
          <Tooltip :text="opened(row)?.hint">
            <span
              :class="
                cn(
                  'text-base font-semibold',
                  trendClass(row.change),
                  row.limitUp && '-mr-1 rounded-sm bg-limit-up px-1 text-limit-up-foreground',
                  row.limitDown && '-mr-1 rounded-sm bg-limit-down px-1 text-limit-down-foreground',
                  opened(row) && ['-mr-1 rounded-sm px-1 ring-1 ring-inset', opened(row)!.ring],
                )
              "
            >
              {{ formatPriceOf(row.id, row.price) }}
            </span>
          </Tooltip>
        </div>
        <div role="cell" class="w-16 shrink-0 text-right" :class="trendClass(row.change)">
          <div class="text-xs font-medium">{{ formatPercent(row.changeRatio) }}</div>
          <div class="text-2xs">{{ formatChangeOf(row.id, row.change, previousClose(row)) }}</div>
        </div>
        <div v-if="extraLabel" role="cell" class="w-16 shrink-0 text-right text-xs">
          {{ row.extra ?? '—' }}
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
