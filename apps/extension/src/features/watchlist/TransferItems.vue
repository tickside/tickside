<script setup lang="ts">
import { ChevronRight, CopyPlus, FolderInput } from '@lucide/vue'
import {
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from 'reka-ui'
import { computed } from 'vue'

import { MAX_ITEMS_PER_GROUP } from '@/domain/watchlist'
import { useWatchlist } from '@/stores/watchlist'
import { useSubmenuIntent } from '@/ui/menu/submenu-intent'

import { MENU_CONTENT, MENU_ITEM } from './group-item-menu'

/**
 * 移到群組 › and 複製到群組 ›, listing every other group with how full it is, for a menu inside
 * a DropdownMenuRoot (the row menu and the toolbar's 群組 menu).
 */
const props = defineProps<{ groupId: string }>()
const emit = defineEmits<{ transfer: [{ toId: string; move: boolean }] }>()

const watchlist = useWatchlist()
const others = computed(() =>
  (watchlist.groups.value ?? []).filter((group) => group.id !== props.groupId),
)
const submenus = useSubmenuIntent<'move' | 'copy'>()
const SUBS = [
  { id: 'move', label: '移到群組', icon: FolderInput, move: true },
  { id: 'copy', label: '複製到群組', icon: CopyPlus, move: false },
] as const
</script>

<template>
  <DropdownMenuItem v-if="others.length === 0" disabled :class="MENU_ITEM">
    <FolderInput class="size-3.5" />沒有其他群組
  </DropdownMenuItem>
  <template v-else>
    <DropdownMenuSub
      v-for="sub in SUBS"
      :key="sub.id"
      :open="submenus.isOpen(sub.id)"
      @update:open="submenus.setOpen(sub.id, $event)"
    >
      <DropdownMenuSubTrigger
        :class="MENU_ITEM"
        @pointerenter="submenus.enter(sub.id, $event)"
        @pointerleave="submenus.leave"
      >
        <component :is="sub.icon" class="size-3.5" />
        <span class="flex-1">{{ sub.label }}</span>
        <ChevronRight class="size-3.5 text-subtle-foreground" />
      </DropdownMenuSubTrigger>
      <DropdownMenuPortal>
        <DropdownMenuSubContent :side-offset="4" :collision-padding="8" :class="MENU_CONTENT">
          <DropdownMenuItem
            v-for="group in others"
            :key="group.id"
            :class="MENU_ITEM"
            @select="emit('transfer', { toId: group.id, move: sub.move })"
          >
            <span class="min-w-0 flex-1 truncate">{{ group.name }}</span>
            <span class="text-2xs text-subtle-foreground">
              {{ group.items.length
              }}<template v-if="group.items.length >= MAX_ITEMS_PER_GROUP"> · 已滿</template>
            </span>
          </DropdownMenuItem>
        </DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
  </template>
</template>
