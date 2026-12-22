<script setup lang="ts">
import { Check, ChevronDown, ChevronRight } from '@lucide/vue'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed } from 'vue'

import { useSettings } from '@/stores/settings'
import Tooltip from '@/ui/tooltip/Tooltip'

import { COLUMNS, resolveColumns, resolveView, VIEWS } from './columns'
import { TERMINAL_COLUMNS } from './terminal-text'

const settings = useSettings()
const customIds = computed(() => settings.settings.value?.watchlistColumns ?? null)
const view = computed(() =>
  resolveView(settings.settings.value?.watchlistView ?? null, customIds.value),
)
// Work mode's terminal theme: views and columns by their terminal names, the usual ones in hover.
const working = computed(() => Boolean(settings.settings.value?.workMode))
const columnLabel = (column: (typeof COLUMNS)[number]) =>
  working.value ? (TERMINAL_COLUMNS[column.id]?.label ?? column.id) : column.label
const custom = computed(() => new Set(resolveColumns(customIds.value).map((c) => c.id)))

/** Editing the custom columns switches to the custom view, so the edit is visible at once. */
function toggle(id: string, on: boolean) {
  const next = COLUMNS.filter((c) => (c.id === id ? on : custom.value.has(c.id))).map((c) => c.id)
  settings.set('watchlistColumns', next)
  settings.set('watchlistView', 'custom')
}

const item =
  'relative flex h-7 cursor-pointer items-center rounded-md pr-2 pl-7 outline-none data-highlighted:bg-accent-raised data-[state=open]:bg-accent'
const content =
  'z-20 min-w-36 rounded-lg border bg-surface-raised p-1 text-sm shadow-lg max-h-(--reka-dropdown-menu-content-available-height) scroll-y'
</script>

<template>
  <DropdownMenuRoot>
    <Tooltip :text="working ? `檢視：${view.label}` : undefined">
      <DropdownMenuTrigger
        aria-label="檢視模式"
        class="flex h-6 shrink-0 items-center gap-0.5 rounded-md pr-1 pl-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent"
      >
        {{ working ? `view:${view.terminal}` : view.label }}
        <ChevronDown class="size-3.5" />
      </DropdownMenuTrigger>
    </Tooltip>
    <DropdownMenuPortal>
      <DropdownMenuContent align="end" :side-offset="4" :collision-padding="8" :class="content">
        <DropdownMenuRadioGroup
          :model-value="view.id"
          @update:model-value="settings.set('watchlistView', String($event))"
        >
          <Tooltip v-for="v in VIEWS" :key="v.id" :text="working ? v.label : undefined">
            <DropdownMenuRadioItem :value="v.id" :class="item">
              <DropdownMenuItemIndicator class="absolute left-2">
                <Check class="size-3.5" />
              </DropdownMenuItemIndicator>
              {{ working ? v.terminal : v.label }}
            </DropdownMenuRadioItem>
          </Tooltip>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator class="my-1 h-px bg-border" />
        <DropdownMenuSub>
          <DropdownMenuSubTrigger :class="item">
            <span class="flex-1">{{ working ? 'columns' : '自訂欄位' }}</span>
            <ChevronRight class="size-3.5 text-subtle-foreground" />
          </DropdownMenuSubTrigger>
          <DropdownMenuPortal>
            <DropdownMenuSubContent
              :side-offset="4"
              :collision-padding="8"
              :class="[content, 'scroll-y max-h-(--reka-dropdown-menu-content-available-height)']"
            >
              <Tooltip
                v-for="column in COLUMNS"
                :key="column.id"
                :text="working ? column.label : undefined"
              >
                <DropdownMenuCheckboxItem
                  :model-value="custom.has(column.id)"
                  :class="item"
                  @select.prevent
                  @update:model-value="toggle(column.id, $event)"
                >
                  <DropdownMenuItemIndicator class="absolute left-2">
                    <Check class="size-3.5" />
                  </DropdownMenuItemIndicator>
                  {{ columnLabel(column) }}
                </DropdownMenuCheckboxItem>
              </Tooltip>
            </DropdownMenuSubContent>
          </DropdownMenuPortal>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
