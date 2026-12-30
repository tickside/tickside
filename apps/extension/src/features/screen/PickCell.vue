<script setup lang="ts">
import { Check } from '@lucide/vue'

import Skeleton from '@/ui/loading/Skeleton.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

/**
 * One of many that can be picked together, two to a line: its name, and how many stocks at the
 * right where they can be compared. Without a frame or an empty box: only what is picked stands out.
 * The name is never cut short: where all do not fit, the count goes to a second line, out of view.
 */
defineProps<{
  name: string
  picked: boolean
  /** Empty while it is not known. */
  count: string
  waiting?: boolean
  hint?: string | undefined
}>()
const emit = defineEmits<{ toggle: [] }>()
</script>

<template>
  <Tooltip :text="hint">
    <button
      type="button"
      role="checkbox"
      data-pick
      :aria-checked="picked"
      class="flex h-7 w-full min-w-0 flex-wrap content-start items-center gap-x-0.5 overflow-hidden rounded-md px-1 text-left leading-7 transition-colors focus-visible:outline-offset-[-2px] @[22rem]:gap-x-1 @[22rem]:px-1.5"
      :class="picked ? 'bg-selected hover:bg-selected-hover' : 'hover:bg-accent'"
      @click="emit('toggle')"
    >
      <slot />
      <span
        class="min-w-0 grow truncate text-xs/7 @[22rem]:text-sm/7"
        :class="picked && 'font-medium'"
        data-name
        >{{ name }}</span
      >
      <Check
        v-if="picked"
        class="size-3 shrink-0 text-primary @[22rem]:size-3.5"
        aria-hidden="true"
      />
      <Skeleton v-if="waiting && !count" class="h-2.5 w-6 shrink-0" />
      <span v-else class="shrink-0 text-xs/7 text-muted-foreground tabular-nums">{{ count }}</span>
    </button>
  </Tooltip>
</template>
