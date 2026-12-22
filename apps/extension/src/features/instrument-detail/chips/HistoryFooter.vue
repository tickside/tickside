<script setup lang="ts">
import { CHIPS_MORE } from './grid'

/**
 * The 28 px row under a paged history (vision.md「資料的深度」): optionally a collapse or expand
 * toggle on the left; on the right, the button that loads the next older page, the progress while
 * it loads (the exchange's rate limit makes it slow, so the row says why), or the source's start
 * once there is nothing older. Progress is announced politely to screen readers.
 */
defineProps<{
  /** Label of the expand/collapse toggle; none when the list is never collapsed. */
  toggle?: string | null
  /** `load`: older pages exist; `loading`: a page is on its way; `start`: nothing older. */
  state: 'load' | 'loading' | 'start'
  loadLabel: string
  /** Progress text while loading, or the start notice. */
  status: string
  /** Progress that changes every few seconds: the caller announces it itself, less often. */
  quiet?: boolean
}>()
const emit = defineEmits<{ toggle: []; load: [] }>()
</script>

<template>
  <div class="flex">
    <button v-if="toggle" type="button" :class="CHIPS_MORE" class="flex-1" @click="emit('toggle')">
      {{ toggle }}
    </button>
    <button
      v-if="state === 'load'"
      type="button"
      :class="CHIPS_MORE"
      class="flex-1"
      @click="emit('load')"
    >
      {{ loadLabel }}
    </button>
    <p
      v-else
      class="flex min-h-7 flex-1 items-center justify-center px-3 py-1 text-center text-2xs text-subtle-foreground"
      :aria-live="quiet ? 'off' : 'polite'"
    >
      {{ status }}
    </p>
  </div>
</template>
