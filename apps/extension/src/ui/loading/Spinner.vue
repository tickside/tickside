<script setup lang="ts">
import { LoaderCircle } from '@lucide/vue'

/**
 * Loading indicator for content whose shape is not known in advance (charts, a page still
 * loading). Centred in its box; the label is read by screen readers and shown beside it.
 */
withDefaults(defineProps<{ label?: string }>(), { label: '載入中' })
</script>

<template>
  <div
    role="status"
    class="flex h-full items-center justify-center gap-2 text-xs text-muted-foreground"
  >
    <LoaderCircle
      class="size-4 animate-spin text-subtle-foreground motion-reduce:animate-none"
      aria-hidden="true"
    />
    <span>{{ label }}</span>
  </div>
</template>
