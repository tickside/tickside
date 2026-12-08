<script setup lang="ts">
import { Ellipsis, FolderCog, Info, Settings } from '@lucide/vue'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'

const emit = defineEmits<{ groups: []; settings: []; about: [] }>()

const item =
  'flex h-7 cursor-pointer items-center gap-2 rounded-md px-2 outline-none data-highlighted:bg-accent-raised'
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger
      aria-label="更多"
      title="更多"
      class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent"
    >
      <Ellipsis class="size-3.5" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        side="top"
        align="end"
        :side-offset="4"
        :collision-padding="8"
        class="z-20 max-h-(--reka-dropdown-menu-content-available-height) min-w-40 overflow-y-auto rounded-lg border bg-surface-raised p-1 text-sm shadow-lg"
      >
        <DropdownMenuItem :class="item" @select="emit('groups')">
          <FolderCog class="size-3.5" />管理自選群組
        </DropdownMenuItem>
        <DropdownMenuItem :class="item" @select="emit('settings')">
          <Settings class="size-3.5" />設定
        </DropdownMenuItem>
        <DropdownMenuItem :class="item" @select="emit('about')">
          <Info class="size-3.5" />關於 tickside
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
