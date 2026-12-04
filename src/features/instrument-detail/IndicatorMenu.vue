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

import { OVERLAYS, PANES, resolveOverlays, resolvePane } from './indicators'

const settings = useSettings()
const overlays = computed(
  () => new Set(resolveOverlays(settings.settings.value?.chartOverlays ?? null).map((i) => i.id)),
)
const pane = computed(() => resolvePane(settings.settings.value?.chartPane ?? null)?.id ?? 'none')

function toggleOverlay(id: string, on: boolean) {
  settings.set(
    'chartOverlays',
    OVERLAYS.filter((i) => (i.id === id ? on : overlays.value.has(i.id))).map((i) => i.id),
  )
}

const item =
  'relative flex h-7 cursor-pointer items-center rounded-md pr-2 pl-7 outline-none data-highlighted:bg-accent'
const label = 'px-2 py-1 text-2xs text-subtle-foreground'
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger
      class="flex h-6 shrink-0 items-center gap-0.5 rounded-md pr-1 pl-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent"
    >
      指標
      <ChevronDown class="size-3.5" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        align="end"
        :side-offset="4"
        :collision-padding="8"
        class="z-20 min-w-36 rounded-lg border bg-surface-raised p-1 text-sm shadow-lg"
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
        <DropdownMenuLabel :class="label">副圖</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          :model-value="pane"
          @update:model-value="settings.set('chartPane', $event === 'none' ? null : String($event))"
        >
          <DropdownMenuRadioItem
            v-for="option in [{ id: 'none', label: '無' }, ...PANES]"
            :key="option.id"
            :value="option.id"
            :class="item"
            @select.prevent
          >
            <DropdownMenuItemIndicator class="absolute left-2">
              <Check class="size-3.5" />
            </DropdownMenuItemIndicator>
            {{ option.label }}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
