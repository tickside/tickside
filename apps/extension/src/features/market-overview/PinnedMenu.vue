<script setup lang="ts">
import { ArrowLeft, ArrowRight, PinOff } from '@lucide/vue'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
} from 'reka-ui'
import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { usePinned } from '@/stores/pinned'

import { togglePinned } from './pinned-actions'

/** One menu for every tile, anchored at the pointer (right-click) or the tile (keyboard). */
const props = defineProps<{
  instrumentId: InstrumentId
  label: string
  reference: Element | { getBoundingClientRect: () => DOMRect }
  returnFocus: HTMLElement | null
}>()
const emit = defineEmits<{ close: [] }>()

const pinned = usePinned()
const index = computed(() => pinned.list.value.indexOf(props.instrumentId))

function onCloseAutoFocus(event: Event) {
  event.preventDefault()
  props.returnFocus?.focus()
}

const item =
  'flex h-7 cursor-pointer items-center gap-2 rounded-md px-2 outline-none data-disabled:cursor-default data-disabled:opacity-50 data-highlighted:bg-accent-raised'
</script>

<template>
  <DropdownMenuRoot :open="true" @update:open="!$event && emit('close')">
    <DropdownMenuPortal>
      <DropdownMenuContent
        :reference="reference"
        align="start"
        :side-offset="2"
        :collision-padding="8"
        class="z-20 max-h-(--reka-dropdown-menu-content-available-height) min-w-36 overflow-y-auto rounded-lg border bg-surface-raised p-1 text-sm shadow-lg"
        @close-auto-focus="onCloseAutoFocus"
      >
        <div class="truncate px-2 py-1 text-2xs text-subtle-foreground">{{ label }}</div>
        <DropdownMenuItem
          :class="item"
          :disabled="index <= 0"
          @select="pinned.shift(instrumentId, -1)"
        >
          <ArrowLeft class="size-3.5" />往前移
        </DropdownMenuItem>
        <DropdownMenuItem
          :class="item"
          :disabled="index < 0 || index >= pinned.list.value.length - 1"
          @select="pinned.shift(instrumentId, 1)"
        >
          <ArrowRight class="size-3.5" />往後移
        </DropdownMenuItem>
        <DropdownMenuSeparator class="my-1 h-px bg-border" />
        <DropdownMenuItem :class="item" @select="togglePinned(instrumentId, label)">
          <PinOff class="size-3.5" />取消置頂
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
