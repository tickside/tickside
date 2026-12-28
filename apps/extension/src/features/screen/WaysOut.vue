<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'

import type { WayOut } from './screen-view'

/** What to change when nothing is found, one press each. */
defineProps<{ ways: readonly WayOut[] }>()
const emit = defineEmits<{ take: [way: WayOut] }>()
</script>

<template>
  <ul class="divide-y border-t" aria-label="可以怎麼改">
    <li v-for="way in ways" :key="way.text">
      <button
        type="button"
        class="flex h-8 w-full items-center justify-between gap-2 px-3 text-left text-xs font-medium transition-colors hover:bg-accent focus-visible:outline-offset-[-2px]"
        @click="emit('take', way)"
      >
        {{ way.text }}
        <ChevronRight class="size-3.5 shrink-0 text-subtle-foreground" />
      </button>
    </li>
  </ul>
</template>
