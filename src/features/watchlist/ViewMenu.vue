<script setup lang="ts">
import { Check, ChevronDown } from '@lucide/vue'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItemIndicator,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed } from 'vue'

import { useSettings } from '@/stores/settings'

import { COLUMNS, resolveColumns, resolveView, VIEWS } from './columns'

const settings = useSettings()
const customIds = computed(() => settings.settings.value?.watchlistColumns ?? null)
const view = computed(() =>
  resolveView(settings.settings.value?.watchlistView ?? null, customIds.value),
)
const custom = computed(() => new Set(resolveColumns(customIds.value).map((c) => c.id)))

/** Editing the custom columns switches to the custom view, so the edit is visible at once. */
function toggle(id: string, on: boolean) {
  const next = COLUMNS.filter((c) => (c.id === id ? on : custom.value.has(c.id))).map((c) => c.id)
  settings.set('watchlistColumns', next)
  settings.set('watchlistView', 'custom')
}

const item =
  'relative flex h-7 cursor-pointer items-center rounded-md pr-2 pl-7 outline-none data-highlighted:bg-accent'
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger
      aria-label="檢視模式"
      class="flex h-6 shrink-0 items-center gap-0.5 rounded-md pr-1 pl-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent"
    >
      {{ view.label }}
      <ChevronDown class="size-3.5" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        align="end"
        :side-offset="4"
        class="z-20 max-h-(--reka-dropdown-menu-content-available-height) min-w-40 overflow-y-auto rounded-lg border bg-surface-raised p-1 text-sm shadow-lg"
      >
        <DropdownMenuRadioGroup
          :model-value="view.id"
          @update:model-value="settings.set('watchlistView', String($event))"
        >
          <DropdownMenuRadioItem v-for="v in VIEWS" :key="v.id" :value="v.id" :class="item">
            <DropdownMenuItemIndicator class="absolute left-2">
              <Check class="size-3.5" />
            </DropdownMenuItemIndicator>
            {{ v.label }}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator class="my-1 h-px bg-border" />
        <DropdownMenuLabel class="px-2 py-1 text-2xs text-subtle-foreground">
          自訂欄位
        </DropdownMenuLabel>
        <DropdownMenuCheckboxItem
          v-for="column in COLUMNS"
          :key="column.id"
          :model-value="custom.has(column.id)"
          :class="item"
          @select.prevent
          @update:model-value="toggle(column.id, $event)"
        >
          <DropdownMenuItemIndicator class="absolute left-2">
            <Check class="size-3.5" />
          </DropdownMenuItemIndicator>
          {{ column.label }}
        </DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
