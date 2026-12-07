<script setup lang="ts">
import {
  ArrowUpToLine,
  Check,
  ChevronRight,
  FolderInput,
  ListChecks,
  Pin,
  Trash2,
} from '@lucide/vue'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from 'reka-ui'
import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { togglePinned } from '@/features/market-overview/pinned-actions'
import { usePinned } from '@/stores/pinned'
import { useWatchlist } from '@/stores/watchlist'
import { useSubmenuIntent } from '@/ui/menu/submenu-intent'

import { attempt, removeFromGroup } from './actions'
import { MEMBERSHIP_MENU } from './membership-menu'
import MembershipItems from './MembershipItems.vue'

/**
 * One menu instance for every row, anchored to whatever opened it: the row's ⋯ button or the
 * pointer position of a right-click. Rendered only while open (and loaded on first use).
 * Group lists live in submenus, so the top level stays short however many groups there are.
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
  (watchlist.groups.value ?? []).filter((group) => group.id !== activeId.value),
)

const submenus = useSubmenuIntent<'move' | 'groups'>()

function onCloseAutoFocus(event: Event) {
  event.preventDefault()
  props.returnFocus?.focus()
}

const item =
  'flex h-7 shrink-0 cursor-pointer items-center gap-2 rounded-md px-2 outline-none data-disabled:cursor-default data-disabled:opacity-50 data-highlighted:bg-accent-raised data-[state=open]:bg-accent-raised'
const content =
  'z-20 min-w-40 rounded-lg border bg-surface-raised p-1 text-sm shadow-lg max-h-(--reka-dropdown-menu-content-available-height) overflow-y-auto'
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
        <DropdownMenuItem :class="item" @select="watchlist.pin(instrumentId)">
          <ArrowUpToLine class="size-3.5" />移到最上方
        </DropdownMenuItem>
        <DropdownMenuSub
          v-if="others.length > 0"
          :open="submenus.isOpen('move')"
          @update:open="submenus.setOpen('move', $event)"
        >
          <DropdownMenuSubTrigger
            :class="item"
            @pointerenter="submenus.enter('move', $event)"
            @pointerleave="submenus.leave"
          >
            <FolderInput class="size-3.5" />
            <span class="flex-1">移到群組</span>
            <ChevronRight class="size-3.5 text-subtle-foreground" />
          </DropdownMenuSubTrigger>
          <DropdownMenuPortal>
            <DropdownMenuSubContent
              :side-offset="4"
              :collision-padding="8"
              :class="[content, 'max-w-56']"
            >
              <DropdownMenuItem
                v-for="group in others"
                :key="group.id"
                :class="item"
                @select="attempt(() => watchlist.transfer(instrumentId, group.id, { move: true }))"
              >
                <span class="truncate">{{ group.name }}</span>
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuPortal>
        </DropdownMenuSub>
        <!-- Same checklist as the detail star and market rows; here it never switches groups. -->
        <DropdownMenuSub
          :open="submenus.isOpen('groups')"
          @update:open="submenus.setOpen('groups', $event)"
        >
          <DropdownMenuSubTrigger
            :class="item"
            @pointerenter="submenus.enter('groups', $event)"
            @pointerleave="submenus.leave"
          >
            <ListChecks class="size-3.5" />
            <span class="flex-1">自選群組</span>
            <ChevronRight class="size-3.5 text-subtle-foreground" />
          </DropdownMenuSubTrigger>
          <DropdownMenuPortal>
            <DropdownMenuSubContent
              :side-offset="4"
              :collision-padding="8"
              :class="MEMBERSHIP_MENU"
            >
              <MembershipItems
                :instrument-id="instrumentId"
                :label="name"
                :make-current="false"
                :with-pinned="false"
              />
            </DropdownMenuSubContent>
          </DropdownMenuPortal>
        </DropdownMenuSub>
        <DropdownMenuCheckboxItem
          :model-value="pinned.has(instrumentId)"
          :class="item"
          @select.prevent
          @update:model-value="togglePinned(instrumentId, name)"
        >
          <Pin class="size-3.5" />
          <span class="flex-1">置頂</span>
          <DropdownMenuItemIndicator>
            <Check class="size-3.5" />
          </DropdownMenuItemIndicator>
        </DropdownMenuCheckboxItem>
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
