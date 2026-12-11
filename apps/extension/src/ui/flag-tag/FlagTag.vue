<script setup lang="ts">
import type { FlagTag } from './types'

/**
 * 注意、處置 as a neutral tag (ADR 0017): 11 px foreground text in a 1 px `border-strong` frame,
 * 4 px corners. A disposition announced but not yet in force has a dashed frame (its text says
 * 將處置 as well); 注意累計 is told apart by its words alone. Never a trend colour: these are not
 * price moves.
 */
defineProps<{ tag: FlagTag }>()
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center rounded-sm border border-border-strong px-1 text-2xs leading-3 font-normal text-foreground"
    :class="tag.kind === 'upcoming' && 'border-dashed'"
    >{{ tag.text }}</span
  >
</template>
