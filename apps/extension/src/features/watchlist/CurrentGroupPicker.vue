<script setup lang="ts">
import { Check, ChevronDown } from '@lucide/vue'
import {
  DropdownMenuContent,
  DropdownMenuItemIndicator,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed } from 'vue'

import { useWatchlist } from '@/stores/watchlist'
import { cn } from '@/ui/cn'
import Tooltip from '@/ui/tooltip/Tooltip'

/**
 * Shows and switches the current group where ＋ buttons add without the watchlist in view
 * (rankings, sector constituents): "加入：自選 ▾".
 */
defineProps<{
  /** Classes for the 加入： prefix, e.g. to drop it in a narrow container (the title keeps it). */
  labelClass?: string
}>()

const watchlist = useWatchlist()
const current = computed(() => watchlist.activeGroup.value)

const item =
  'relative flex h-7 cursor-pointer items-center rounded-md pr-2 pl-7 outline-none data-highlighted:bg-accent-raised'
</script>

<template>
  <DropdownMenuRoot>
    <Tooltip :text="`＋ 會加入「${current?.name ?? ''}」`">
      <DropdownMenuTrigger
        class="flex h-6 max-w-36 min-w-0 items-center gap-0.5 rounded-md pr-1 pl-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent"
      >
        <span :class="cn('shrink-0', labelClass)">加入：</span>
        <span class="truncate font-medium text-foreground">{{ current?.name }}</span>
        <ChevronDown class="size-3.5 shrink-0" />
      </DropdownMenuTrigger>
    </Tooltip>
    <DropdownMenuPortal>
      <DropdownMenuContent
        align="end"
        :side-offset="4"
        :collision-padding="8"
        class="scroll-y z-20 max-h-(--reka-dropdown-menu-content-available-height) max-w-56 min-w-36 rounded-lg border bg-surface-raised p-1 text-sm shadow-lg"
      >
        <DropdownMenuLabel class="px-2 py-1 text-2xs text-subtle-foreground">
          ＋ 加入的群組
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          class="scroll-y max-h-56"
          :model-value="current?.id"
          @update:model-value="watchlist.setActiveGroup(String($event))"
        >
          <DropdownMenuRadioItem
            v-for="group in watchlist.groups.value ?? []"
            :key="group.id"
            :value="group.id"
            :class="item"
          >
            <DropdownMenuItemIndicator class="absolute left-2">
              <Check class="size-3.5" />
            </DropdownMenuItemIndicator>
            <span class="truncate">{{ group.name }}</span>
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
