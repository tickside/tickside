<script setup lang="ts">
import { Check, Ellipsis, FolderCog, Info, Settings } from '@lucide/vue'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed } from 'vue'

import { DEFAULT_SETTINGS, useSettings } from '@/stores/settings'

const emit = defineEmits<{ groups: []; settings: []; about: [] }>()

const settings = useSettings()
const workMode = computed(() => (settings.settings.value ?? DEFAULT_SETTINGS).workMode)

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
        class="scroll-y z-20 max-h-(--reka-dropdown-menu-content-available-height) min-w-40 rounded-lg border bg-surface-raised p-1 text-sm shadow-lg"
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
        <DropdownMenuSeparator class="my-1 h-px bg-border" />
        <DropdownMenuCheckboxItem
          :model-value="workMode"
          :class="item"
          title="拿掉漲跌的紅綠、遮住帳務金額與工具列數字（快捷鍵預設 Alt+Shift+L）"
          @update:model-value="settings.set('workMode', $event === true)"
        >
          <span class="grid size-3.5 place-items-center">
            <DropdownMenuItemIndicator><Check class="size-3.5" /></DropdownMenuItemIndicator>
          </span>
          低調模式
        </DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
