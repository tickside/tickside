<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'
import { computed } from 'vue'

import { DEFAULT_SETTINGS, useSettings } from '@/stores/settings'

import { workSummary } from './work-options'

/**
 * Work mode in the list of settings. Two controls side by side, not one inside the other: the text
 * opens its page (`open`), the checkbox on the right turns it on and off from here.
 */
const emit = defineEmits<{ open: [] }>()

const store = useSettings()
const current = computed(() => store.settings.value ?? DEFAULT_SETTINGS)
</script>

<template>
  <li class="flex border-b text-xs">
    <button
      type="button"
      aria-label="低調模式的細項設定"
      aria-describedby="settings-work-summary"
      class="min-w-0 flex-1 py-2 pr-1.5 pl-3 text-left transition-colors hover:bg-accent focus-visible:outline-offset-[-2px]"
      @click="emit('open')"
    >
      <span class="flex items-center gap-0.5 font-medium">
        低調模式
        <ChevronRight class="size-3.5 text-subtle-foreground" aria-hidden="true" />
      </span>
      <span id="settings-work-summary" class="block text-2xs text-pretty text-muted-foreground">{{
        workSummary(current)
      }}</span>
    </button>
    <label class="flex items-center pr-3 pl-1.5 transition-colors hover:bg-accent">
      <input
        type="checkbox"
        aria-label="開啟低調模式"
        :checked="current.workMode"
        class="size-3.5 accent-primary scheme-light dark:scheme-dark"
        @change="store.set('workMode', ($event.target as HTMLInputElement).checked)"
      />
    </label>
  </li>
</template>
