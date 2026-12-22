<script setup lang="ts">
/**
 * What a section's figures amount to, in a sentence under its title (`state-lines.ts`); the table
 * below stays as the evidence. In the text colour, never a trend colour: it takes no side.
 */
defineProps<{ text: string }>()
</script>

<template>
  <p class="px-3 pb-1.5 text-xs text-pretty text-foreground">{{ text }}</p>
</template>
