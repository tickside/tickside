<script setup lang="ts">
import { DropdownMenuContent, DropdownMenuPortal, DropdownMenuRoot } from 'reka-ui'

import type { InstrumentId } from '@/domain/instrument'

import MembershipItems from './MembershipItems.vue'

/** The membership menu opened by a right-click, anchored at the pointer. Rendered while open. */
const props = defineProps<{
  instrumentId: InstrumentId
  label: string
  reference: { getBoundingClientRect: () => DOMRect } | Element
  returnFocus: HTMLElement | null
}>()
const emit = defineEmits<{ close: [] }>()

function onCloseAutoFocus(event: Event) {
  event.preventDefault()
  props.returnFocus?.focus()
}
</script>

<template>
  <DropdownMenuRoot :open="true" @update:open="!$event && emit('close')">
    <DropdownMenuPortal>
      <DropdownMenuContent
        :reference="reference"
        align="start"
        :side-offset="2"
        :collision-padding="8"
        class="z-20 max-h-(--reka-dropdown-menu-content-available-height) max-w-56 min-w-40 overflow-y-auto rounded-lg border bg-surface-raised p-1 text-sm shadow-lg"
        @close-auto-focus="onCloseAutoFocus"
      >
        <MembershipItems :instrument-id="instrumentId" :label="label" />
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
