<script setup lang="ts">
import { ArrowDown, ArrowUp, Check, ChevronDown, X } from '@lucide/vue'
import {
  DropdownMenuContent,
  DropdownMenuItem,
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

import { PANES, type ResolvedPane } from './indicators'

/** The name button at the top-left of an indicator pane: swap, move or remove that pane. */
const props = defineProps<{ panes: readonly ResolvedPane[]; index: number }>()
const emit = defineEmits<{ replace: [id: string]; move: [step: -1 | 1]; remove: [] }>()

const current = computed(() => props.panes[props.index]!.def)
const shown = computed(() => new Set(props.panes.map((pane) => pane.def.id)))

const item =
  'relative flex h-7 cursor-pointer items-center gap-2 rounded-md pr-2 pl-7 outline-none data-disabled:cursor-default data-disabled:opacity-50 data-highlighted:bg-accent-raised'
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger
      class="pointer-events-auto flex h-5 items-center gap-0.5 rounded-sm pr-0.5 pl-1 font-medium text-muted-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent"
    >
      {{ current.label }}
      <ChevronDown class="size-3" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        align="start"
        :side-offset="4"
        :collision-padding="8"
        class="z-20 max-h-(--reka-dropdown-menu-content-available-height) min-w-36 overflow-y-auto rounded-lg border bg-surface-raised p-1 text-sm shadow-lg"
      >
        <DropdownMenuLabel class="px-2 py-1 text-2xs text-subtle-foreground"
          >副圖指標</DropdownMenuLabel
        >
        <DropdownMenuRadioGroup
          :model-value="current.id"
          @update:model-value="emit('replace', String($event))"
        >
          <DropdownMenuRadioItem
            v-for="pane in PANES"
            :key="pane.id"
            :value="pane.id"
            :disabled="pane.id !== current.id && shown.has(pane.id)"
            :class="item"
          >
            <DropdownMenuItemIndicator class="absolute left-2">
              <Check class="size-3.5" />
            </DropdownMenuItemIndicator>
            {{ pane.label }}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator class="my-1 h-px bg-border" />
        <DropdownMenuItem :class="item" :disabled="index === 0" @select="emit('move', -1)">
          <ArrowUp class="absolute left-2 size-3.5" />上移
        </DropdownMenuItem>
        <DropdownMenuItem
          :class="item"
          :disabled="index === panes.length - 1"
          @select="emit('move', 1)"
        >
          <ArrowDown class="absolute left-2 size-3.5" />下移
        </DropdownMenuItem>
        <DropdownMenuItem :class="item" @select="emit('remove')">
          <X class="absolute left-2 size-3.5" />移除副圖
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
