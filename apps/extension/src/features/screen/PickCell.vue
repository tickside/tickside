<script setup lang="ts">
import { Check } from '@lucide/vue'

import Skeleton from '@/ui/loading/Skeleton.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

/**
 * One of many that can be picked together, two to a line: its name, and how many stocks at the
 * right where they can be compared. Without a frame or an empty box: only what is picked stands out.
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
      :aria-checked="picked"
      class="flex h-7 w-full min-w-0 items-center gap-1 rounded-md px-1.5 text-left transition-colors focus-visible:outline-offset-[-2px]"
      :class="picked ? 'bg-selected' : 'hover:bg-accent'"
      @click="emit('toggle')"
    >
      <slot />
      <span
        class="min-w-0 flex-1 truncate text-xs @[22rem]:text-sm"
        :class="picked && 'font-medium'"
        data-name
        >{{ name }}</span
      >
      <Check v-if="picked" class="size-3.5 shrink-0 text-primary" aria-hidden="true" />
      <Skeleton v-if="waiting && !count" class="h-2.5 w-6 shrink-0" />
      <span v-else class="shrink-0 text-xs text-muted-foreground tabular-nums">{{ count }}</span>
    </button>
  </Tooltip>
</template>
