<script setup lang="ts">
import { Check, Ellipsis, FolderCog, Info, PanelTop, Settings } from '@lucide/vue'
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

import type { Surface } from '@/platform/surface-switch'
import { DEFAULT_SETTINGS, useSettings } from '@/stores/settings'
import { toast } from '@/ui/toast/toast'
import Tooltip from '@/ui/tooltip/Tooltip'

// The side panel's footer has work mode's own button, so ⋯ offers going back to the popup there
// (the popup's footer has 在側邊欄開啟, and ⋯ the work-mode switch).
const props = defineProps<{ surface: Surface }>()
const emit = defineEmits<{ groups: []; settings: []; workSettings: []; about: []; popup: [] }>()

const settings = useSettings()
const workMode = computed(() => (settings.settings.value ?? DEFAULT_SETTINGS).workMode)

/** Turned on from here, it says what changed and where its options are. */
function setWorkMode(on: boolean) {
  settings.set('workMode', on)
  toast(on ? '已開啟低調模式' : '已關閉低調模式', {
    action: on ? { label: '細項設定', run: () => emit('workSettings') } : undefined,
  })
}

const item =
  'flex h-7 cursor-pointer items-center gap-2 rounded-md px-2 outline-none data-highlighted:bg-accent-raised'
</script>

<template>
  <DropdownMenuRoot>
    <Tooltip text="更多">
      <DropdownMenuTrigger
        aria-label="更多"
        class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent"
      >
        <Ellipsis class="size-3.5" />
      </DropdownMenuTrigger>
    </Tooltip>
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
        <DropdownMenuItem
          v-if="props.surface === 'sidepanel'"
          :class="item"
          @select="emit('popup')"
        >
          <PanelTop class="size-3.5" />改回彈出視窗
        </DropdownMenuItem>
        <DropdownMenuSeparator v-if="props.surface === 'popup'" class="my-1 h-px bg-border" />
        <Tooltip
          v-if="props.surface === 'popup'"
          text="terminal 樣式，只存在這台電腦；細項在設定裡調整（快捷鍵預設 Alt+Shift+L）"
        >
          <DropdownMenuCheckboxItem
            :model-value="workMode"
            :class="item"
            @update:model-value="setWorkMode($event === true)"
          >
            <span class="grid size-3.5 place-items-center">
              <DropdownMenuItemIndicator><Check class="size-3.5" /></DropdownMenuItemIndicator>
            </span>
            低調模式
          </DropdownMenuCheckboxItem>
        </Tooltip>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
