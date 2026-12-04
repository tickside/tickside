<script setup lang="ts">
import { Check, Columns3 } from '@lucide/vue'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItemIndicator,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed } from 'vue'

import { useSettings } from '@/stores/settings'

import { COLUMNS, resolveColumns } from './columns'

const settings = useSettings()
const visible = computed(
  () => new Set(resolveColumns(settings.settings.value?.watchlistColumns ?? null).map((c) => c.id)),
)

function toggle(id: string, on: boolean) {
  const next = COLUMNS.filter((c) => (c.id === id ? on : visible.value.has(c.id))).map((c) => c.id)
  settings.set('watchlistColumns', next)
}
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger
      aria-label="選擇欄位"
      class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent"
    >
      <Columns3 class="size-3.5" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        align="end"
        :side-offset="4"
        class="z-20 min-w-40 rounded-lg border bg-surface-raised p-1 text-sm shadow-lg"
      >
        <DropdownMenuLabel class="px-2 py-1 text-2xs text-muted-foreground"
          >顯示欄位</DropdownMenuLabel
        >
        <DropdownMenuCheckboxItem
          v-for="column in COLUMNS"
          :key="column.id"
          :model-value="visible.has(column.id)"
          class="relative flex h-7 cursor-pointer items-center rounded-md pr-2 pl-7 outline-none data-highlighted:bg-accent"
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
