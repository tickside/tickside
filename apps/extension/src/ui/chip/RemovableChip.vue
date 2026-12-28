<script setup lang="ts">
import { X } from '@lucide/vue'

import Tooltip from '../tooltip/Tooltip'

/**
 * One of several picked, with an × to take it out again (an alert's targets).
 */
defineProps<{ removeLabel: string }>()
const emit = defineEmits<{ remove: [] }>()
</script>

<template>
  <span
    class="flex h-6 min-w-0 items-center gap-0.5 rounded-md bg-accent pl-2 text-xs whitespace-nowrap"
  >
    <slot />
    <Tooltip :text="removeLabel">
      <button
        type="button"
        :aria-label="removeLabel"
        class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground transition-colors hover:bg-accent-hover hover:text-foreground"
        @click="emit('remove')"
      >
        <X class="size-3" />
      </button>
    </Tooltip>
  </span>
</template>
