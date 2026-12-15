<script setup lang="ts">
/**
 * A section's heading band on the holding page (DESIGN.md「庫存」, 長頁的區塊標題): a full-bleed
 * sunken strip with hairlines above and below, so the sections of a long page read as sections and
 * not as one more row. The title is 12 px 500 `foreground` (rows are 12 px 400), an optional count
 * after it in 11 px; the default slot is the right side (notes, then actions, `headingAction`).
 * The `h2` holds only the title and count, so it names its section (`aria-labelledby`) without
 * the buttons' text.
 */
defineProps<{ id: string; title: string; count?: string; hint?: string }>()
</script>

<template>
  <div class="flex h-8 items-center gap-1 border-y bg-surface-sunken pr-1.5 pl-3">
    <h2 :id="id" class="min-w-0 flex-1 truncate text-xs" :title="hint">
      <span class="font-medium text-foreground">{{ title }}</span>
      <span v-if="count" class="ml-1.5 text-2xs text-subtle-foreground">{{ count }}</span>
    </h2>
    <slot />
  </div>
</template>
