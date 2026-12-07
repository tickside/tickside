<script setup lang="ts">
import { Check } from '@lucide/vue'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuItemIndicator,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from 'reka-ui'
import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { togglePinned } from '@/features/market-overview/pinned-actions'
import { usePinned } from '@/stores/pinned'
import { useWatchlist } from '@/stores/watchlist'

import { addToGroup, removeFromGroup } from './actions'

/**
 * Body of every "which groups hold this" menu (detail-page star, right-click on market rows, the
 * watchlist row menu's submenu): one checkbox per group, plus 置頂 unless the parent shows it.
 * Adding to a group also makes it the current group (unless `makeCurrent` is off), so the next
 * quick ＋ goes there too and the watchlist opens on it.
 *
 * The parent menu must be a height-capped flex column (`MEMBERSHIP_MENU`): the group list is then
 * its only scroller and gets all the height left, while the title and 置頂 stay put.
 */
const props = withDefaults(
  defineProps<{
    instrumentId: InstrumentId
    label: string
    /** Adding to a group makes it current. Off in the watchlist's own row menu. */
    makeCurrent?: boolean
    /** Show the 置頂 toggle under the groups. Off where the parent menu has its own. */
    withPinned?: boolean
  }>(),
  { makeCurrent: true, withPinned: true },
)

const watchlist = useWatchlist()
const pinned = usePinned()
const activeId = computed(() => watchlist.activeGroup.value?.id)
const groups = computed(() =>
  (watchlist.groups.value ?? []).map((group) => ({
    id: group.id,
    name: group.name,
    has: group.items.includes(props.instrumentId),
  })),
)

function toggle(groupId: string, on: boolean) {
  if (!on) return removeFromGroup(props.instrumentId, groupId, props.label)
  addToGroup(props.instrumentId, groupId, props.label)
  if (props.makeCurrent) watchlist.setActiveGroup(groupId)
}

const item =
  'relative flex h-7 shrink-0 cursor-pointer items-center gap-2 rounded-md pr-2 pl-7 outline-none data-highlighted:bg-accent-raised'
</script>

<template>
  <DropdownMenuLabel class="shrink-0 truncate px-2 py-1 text-2xs text-subtle-foreground">
    {{ label }} · 自選群組
  </DropdownMenuLabel>
  <div class="flex min-h-0 flex-col overflow-y-auto">
    <DropdownMenuCheckboxItem
      v-for="group in groups"
      :key="group.id"
      :model-value="group.has"
      :class="item"
      @select.prevent
      @update:model-value="toggle(group.id, $event)"
    >
      <DropdownMenuItemIndicator class="absolute left-2">
        <Check class="size-3.5" />
      </DropdownMenuItemIndicator>
      <span class="flex-1 truncate">{{ group.name }}</span>
      <span v-if="group.id === activeId" class="text-2xs text-subtle-foreground">目前</span>
    </DropdownMenuCheckboxItem>
  </div>
  <template v-if="withPinned">
    <DropdownMenuSeparator class="my-1 h-px shrink-0 bg-border" />
    <DropdownMenuCheckboxItem
      :model-value="pinned.has(instrumentId)"
      :class="item"
      @select.prevent
      @update:model-value="togglePinned(instrumentId, label)"
    >
      <DropdownMenuItemIndicator class="absolute left-2">
        <Check class="size-3.5" />
      </DropdownMenuItemIndicator>
      置頂
    </DropdownMenuCheckboxItem>
  </template>
</template>
