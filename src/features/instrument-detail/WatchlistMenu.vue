<script setup lang="ts">
import { Check, Star } from '@lucide/vue'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItemIndicator,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed } from 'vue'

import type { InstrumentId } from '@/domain/instrument'
import { togglePinned } from '@/features/market-overview/pinned-actions'
import { addToGroup, removeFromGroup } from '@/features/watchlist/actions'
import { usePinned } from '@/stores/pinned'
import { useWatchlist } from '@/stores/watchlist'
import { cn } from '@/ui/cn'

/** Which groups hold this instrument, and whether it is pinned; each row toggles. */
const props = defineProps<{ instrumentId: InstrumentId; label: string }>()

const watchlist = useWatchlist()
const pinned = usePinned()
const groups = computed(() =>
  (watchlist.groups.value ?? []).map((group) => ({
    id: group.id,
    name: group.name,
    has: group.items.includes(props.instrumentId),
  })),
)
const inAny = computed(() => groups.value.some((group) => group.has))

function toggle(groupId: string, on: boolean) {
  if (on) addToGroup(props.instrumentId, groupId, props.label)
  else removeFromGroup(props.instrumentId, groupId, props.label)
}

const item =
  'relative flex h-7 cursor-pointer items-center rounded-md pr-2 pl-7 outline-none data-highlighted:bg-accent'
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger
      :aria-label="inAny ? '已在自選，調整群組' : '加入自選'"
      :title="inAny ? '已在自選' : '加入自選'"
      class="grid size-7 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent"
    >
      <Star :class="cn('size-4', inAny && 'fill-current text-primary')" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        align="end"
        :side-offset="4"
        :collision-padding="8"
        class="z-20 min-w-40 rounded-lg border bg-surface-raised p-1 text-sm shadow-lg"
      >
        <DropdownMenuLabel class="px-2 py-1 text-2xs text-subtle-foreground">
          加入自選群組
        </DropdownMenuLabel>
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
          {{ group.name }}
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator class="my-1 h-px bg-border" />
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
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
