<script setup lang="ts">
import { useIntersectionObserver } from '@vueuse/core'
import { ref, useTemplateRef } from 'vue'

/**
 * Mounts its content once the user scrolls to it, and keeps it: for a block whose data costs
 * minutes of requests under a tab that is open by default. Its top edge peeking in is not enough,
 * 8rem of it has to show. Until then the `placeholder` slot stands in its place.
 */
const mark = useTemplateRef<HTMLElement>('mark')
const seen = ref(false)
useIntersectionObserver(mark, (entries) => {
  if (entries.some((entry) => entry.isIntersecting)) seen.value = true
})
</script>

<template>
  <slot v-if="seen" />
  <div v-else class="relative min-h-80">
    <slot name="placeholder" />
    <div ref="mark" class="absolute top-32 left-0 size-px" aria-hidden="true" />
  </div>
</template>
