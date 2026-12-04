<script setup lang="ts">
/**
 * A placeholder bar where content of a known shape will appear (list rows, stat grids, tiles).
 * Size it with classes; it pulses unless the user prefers reduced motion.
 */
</script>

<template>
  <div
    aria-hidden="true"
    class="animate-pulse rounded-sm bg-surface-sunken motion-reduce:animate-none"
  />
</template>
