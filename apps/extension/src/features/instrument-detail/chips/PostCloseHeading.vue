<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'

import HelpTip from '@/ui/help/HelpTip.vue'
import type { Help } from '@/ui/help/types'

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
  /** How to read the section, behind a `?` beside the title. */
  help?: Help
}>()
</script>

<template>
  <h2
    class="flex h-8 items-center justify-between gap-2 px-3 text-2xs font-medium text-muted-foreground"
  >
    <!-- The id is the title's alone: the section is named after it, without the button. -->
    <span class="flex shrink-0 items-center gap-0.5">
      <span :id="id">{{ title }}</span>
      <HelpTip v-if="help" :help="help" />
    </span>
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
