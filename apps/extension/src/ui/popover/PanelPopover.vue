<script setup lang="ts">
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'

import { cn } from '../cn'

/**
 * A question behind a button: what is pressed goes in `trigger`, what opens in the default slot.
 * As with the menus, Esc or a press outside only closes it.
 * Same surface as the menus, no entrance animation (DESIGN.md).
 */
const open = defineModel<boolean>('open', { default: false })
defineProps<{
  /** Accessible name of what opens. */
  label: string
  triggerClass?: string
  contentClass?: string
  align?: 'start' | 'end'
}>()
defineOptions({ inheritAttrs: false })
</script>

<template>
  <PopoverRoot v-model:open="open" modal>
    <PopoverTrigger :class="triggerClass" v-bind="$attrs"><slot name="trigger" /></PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        :align="align ?? 'start'"
        :side-offset="4"
        :collision-padding="8"
        :aria-label="label"
        :class="
          cn(
            'z-20 flex max-h-(--reka-popover-content-available-height) max-w-(--reka-popover-content-available-width) flex-col rounded-lg border bg-surface-raised text-sm text-foreground shadow-lg on-raised outline-none',
            contentClass,
          )
        "
      >
        <div class="scroll-y min-h-0"><slot :close="() => (open = false)" /></div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
