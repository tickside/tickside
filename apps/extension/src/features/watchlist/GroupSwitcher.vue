<script setup lang="ts">
import { Check, ChevronDown } from '@lucide/vue'
import {
  DropdownMenuContent,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'

import { useWatchlist } from '@/stores/watchlist'
import Tooltip from '@/ui/tooltip/Tooltip'

/**
 * The managed group's name as the page title, opening a list of the groups to manage another
 * one instead. Switching replaces the page (App), so back still leads where it did.
 */
defineProps<{ groupId: string; name: string }>()
const emit = defineEmits<{ switch: [groupId: string] }>()

const watchlist = useWatchlist()

const item =
  'relative flex h-7 cursor-pointer items-center rounded-md pr-2 pl-7 text-sm font-normal outline-none data-highlighted:bg-accent-raised'
</script>

<template>
  <DropdownMenuRoot>
    <Tooltip text="切換要管理的群組">
      <DropdownMenuTrigger
        class="-mx-1 flex max-w-full min-w-0 items-center gap-0.5 rounded-md px-1 hover:bg-accent data-[state=open]:bg-accent"
      >
        <span class="truncate">{{ name }}</span>
        <ChevronDown class="size-4 shrink-0 text-subtle-foreground" />
      </DropdownMenuTrigger>
    </Tooltip>
    <DropdownMenuPortal>
      <DropdownMenuContent
        align="start"
        :side-offset="4"
        :collision-padding="8"
        class="scroll-y z-20 max-h-(--reka-dropdown-menu-content-available-height) max-w-56 min-w-36 rounded-lg border bg-surface-raised p-1 text-sm shadow-lg"
      >
        <DropdownMenuRadioGroup
          :model-value="groupId"
          @update:model-value="$event !== groupId && emit('switch', String($event))"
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
