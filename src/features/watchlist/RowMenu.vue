<script setup lang="ts">
import { ArrowUpToLine, Check, Copy, FolderInput, Pin, PinOff, Trash2 } from '@lucide/vue'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from 'reka-ui'
import { computed } from 'vue'

import type { InstrumentId } from '@/domain/instrument'
import { togglePinned } from '@/features/market-overview/pinned-actions'
import { usePinned } from '@/stores/pinned'
import { useWatchlist } from '@/stores/watchlist'

import { attempt, removeFromGroup } from './actions'

/**
 * One menu instance for every row, anchored to whatever opened it: the row's ⋯ button or the
 * pointer position of a right-click. Rendered only while open (and loaded on first use).
 */
const props = defineProps<{
  instrumentId: InstrumentId
  name: string
  /** An element, or a virtual one at the pointer (anything with `getBoundingClientRect`). */
  reference: Element | { getBoundingClientRect: () => DOMRect }
  /** `start` for a right-click (menu grows from the pointer), `end` under the ⋯ button. */
  align: 'start' | 'end'
  /** Where focus returns when the menu closes (the ⋯ button), if anywhere. */
  returnFocus?: HTMLElement | null
}>()
const emit = defineEmits<{ close: [] }>()

const watchlist = useWatchlist()
const pinned = usePinned()
const activeId = computed(() => watchlist.activeGroup.value?.id)
const others = computed(() =>
  (watchlist.groups.value ?? [])
    .filter((group) => group.id !== activeId.value)
    .map((group) => ({ ...group, has: group.items.includes(props.instrumentId) })),
)

function onCloseAutoFocus(event: Event) {
  event.preventDefault()
  props.returnFocus?.focus()
}

const item =
  'flex h-7 cursor-pointer items-center gap-2 rounded-md px-2 outline-none data-disabled:cursor-default data-disabled:opacity-50 data-highlighted:bg-accent'
const content = 'z-20 min-w-40 rounded-lg border bg-surface-raised p-1 text-sm shadow-lg'
</script>

<template>
  <DropdownMenuRoot :open="true" @update:open="!$event && emit('close')">
    <DropdownMenuPortal>
      <DropdownMenuContent
        :reference="reference"
        :align="align"
        :side-offset="align === 'start' ? 2 : 4"
        :collision-padding="8"
        :class="content"
        @close-auto-focus="onCloseAutoFocus"
      >
        <div class="truncate px-2 py-1 text-2xs text-subtle-foreground">{{ name }}</div>
        <DropdownMenuItem :class="item" @select="watchlist.pin(instrumentId)">
          <ArrowUpToLine class="size-3.5" />移到最上方
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger :disabled="others.length === 0" :class="item">
            <FolderInput class="size-3.5" />移到群組
          </DropdownMenuSubTrigger>
          <DropdownMenuPortal>
            <DropdownMenuSubContent :side-offset="4" :collision-padding="8" :class="content">
              <DropdownMenuItem
                v-for="group in others"
                :key="group.id"
                :class="item"
                @select="attempt(() => watchlist.transfer(instrumentId, group.id, { move: true }))"
              >
                {{ group.name }}
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuPortal>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger :disabled="others.length === 0" :class="item">
            <Copy class="size-3.5" />複製到群組
          </DropdownMenuSubTrigger>
          <DropdownMenuPortal>
            <DropdownMenuSubContent :side-offset="4" :collision-padding="8" :class="content">
              <DropdownMenuItem
                v-for="group in others"
                :key="group.id"
                :disabled="group.has"
                :class="item"
                @select="attempt(() => watchlist.transfer(instrumentId, group.id, { move: false }))"
              >
                <span class="flex-1">{{ group.name }}</span>
                <Check v-if="group.has" class="size-3.5" aria-label="已在群組中" />
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuPortal>
        </DropdownMenuSub>
        <DropdownMenuItem :class="item" @select="togglePinned(instrumentId, name)">
          <template v-if="pinned.has(instrumentId)"><PinOff class="size-3.5" />取消置頂</template>
          <template v-else><Pin class="size-3.5" />置頂</template>
        </DropdownMenuItem>
        <DropdownMenuSeparator class="my-1 h-px bg-border" />
        <DropdownMenuItem
          :class="[item, 'text-danger data-highlighted:bg-danger-soft']"
          @select="activeId && removeFromGroup(instrumentId, activeId, name)"
        >
          <Trash2 class="size-3.5" />從群組移除
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
