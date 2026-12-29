<script setup lang="ts">
import { Check } from '@lucide/vue'

import { cn } from '@/ui/cn'

/** The box of a row that can be picked along with others; the row itself is the checkbox. */
defineProps<{ checked: boolean }>()
</script>

<template>
  <span
    :class="
      cn(
        'grid size-3.5 shrink-0 place-items-center rounded-sm border',
        checked
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-border-strong bg-background',
      )
    "
  >
    <Check v-if="checked" class="size-3" :stroke-width="3" />
  </span>
</template>
