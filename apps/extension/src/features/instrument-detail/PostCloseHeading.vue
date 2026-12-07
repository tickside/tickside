<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'

import type { PostCloseNote } from './chips-format'

/**
 * A chips section's title row: the title on the left; on the right the trading day the figures
 * describe and when newer data is due (or overdue, with the warning icon). Units live in each
 * table's first header cell, so a narrow panel only ever truncates the schedule.
 */
defineProps<{
  id: string
  title: string
  note?: PostCloseNote | null
  /** How often the source publishes, when it is not daily (e.g. `每週更新`). */
  cadence?: string
}>()
</script>

<template>
  <h2
    :id="id"
    class="flex h-8 items-center justify-between gap-2 px-3 text-2xs font-medium text-muted-foreground"
  >
    <span class="shrink-0">{{ title }}</span>
    <span
      v-if="note || cadence"
      class="flex min-w-0 items-center gap-1 font-normal text-subtle-foreground"
    >
      <TriangleAlert v-if="note?.late" class="size-3 shrink-0 text-warning" aria-hidden="true" />
      <span class="truncate" :class="note?.late && 'text-foreground'">{{
        [note?.note, note && `${note.date} 資料`, cadence].filter(Boolean).join(' · ')
      }}</span>
    </span>
  </h2>
</template>
