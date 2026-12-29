<script setup lang="ts">
import { Check, ChevronDown } from '@lucide/vue'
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

import { useSettings } from '@/stores/settings'

import { MAX_PANES, OVERLAYS, paneLayout, PANES, resolveOverlays, resolvePanes } from './indicators'

/** Switches overlays on the candles, and adds or removes indicator panes (at most MAX_PANES). */
const settings = useSettings()
const overlays = computed(
  () => new Set(resolveOverlays(settings.settings.value?.chartOverlays ?? null).map((i) => i.id)),
)
const panes = computed(() => resolvePanes(settings.settings.value?.chartPanes ?? null))
const shown = computed(() => new Set(panes.value.map((pane) => pane.def.id)))
const full = computed(() => panes.value.length >= MAX_PANES)

function toggleOverlay(id: string, on: boolean) {
  settings.set(
    'chartOverlays',
    OVERLAYS.filter((i) => (i.id === id ? on : overlays.value.has(i.id))).map((i) => i.id),
  )
}

function togglePane(id: string, on: boolean) {
  const index = panes.value.findIndex((pane) => pane.def.id === id)
  settings.set(
    'chartPanes',
    on ? paneLayout.add(panes.value, id) : paneLayout.remove(panes.value, index),
  )
}

const item =
  'relative flex h-7 cursor-pointer items-center rounded-md pr-2 pl-7 outline-none data-disabled:cursor-default data-disabled:opacity-50 data-highlighted:bg-accent-raised'
const label = 'px-2 py-1 text-2xs text-subtle-foreground'
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger
      class="flex h-6 shrink-0 items-center gap-0.5 rounded-md pr-0.5 pl-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent @[23rem]/bar:pr-1 @[23rem]/bar:pl-2"
    >
      指標
      <ChevronDown class="size-3.5" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        align="end"
        :side-offset="4"
        :collision-padding="8"
        class="scroll-y z-20 max-h-(--reka-dropdown-menu-content-available-height) min-w-36 rounded-lg border bg-surface-raised p-1 text-sm shadow-lg"
      >
        <DropdownMenuLabel :class="label">主圖</DropdownMenuLabel>
        <DropdownMenuCheckboxItem
          v-for="indicator in OVERLAYS"
          :key="indicator.id"
          :model-value="overlays.has(indicator.id)"
          :class="item"
          @select.prevent
          @update:model-value="toggleOverlay(indicator.id, $event)"
        >
          <DropdownMenuItemIndicator class="absolute left-2">
            <Check class="size-3.5" />
          </DropdownMenuItemIndicator>
          {{ indicator.label }}
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator class="my-1 h-px bg-border" />
        <DropdownMenuLabel :class="label">副圖（最多 {{ MAX_PANES }} 個）</DropdownMenuLabel>
        <DropdownMenuCheckboxItem
          v-for="indicator in PANES"
          :key="indicator.id"
          :model-value="shown.has(indicator.id)"
          :disabled="full && !shown.has(indicator.id)"
          :class="item"
          @select.prevent
          @update:model-value="togglePane(indicator.id, $event)"
        >
          <DropdownMenuItemIndicator class="absolute left-2">
            <Check class="size-3.5" />
          </DropdownMenuItemIndicator>
          {{ indicator.label }}
        </DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
