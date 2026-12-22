<script setup lang="ts">
import type { StateText } from './state-lines'

/**
 * What a section's figures amount to, under its title (`state-lines.ts`); the table below stays as
 * the evidence. The point is set in weight, never a trend colour: it takes no side.
 */
defineProps<{ text: StateText }>()
</script>

<template>
  <p class="px-3 pb-2 text-sm text-pretty text-muted-foreground">
    <template v-for="(part, i) in text" :key="i"
      ><template v-if="typeof part === 'string'">{{ part }}</template
      ><strong v-else class="font-semibold text-foreground">{{ part.strong }}</strong></template
    >
  </p>
</template>
