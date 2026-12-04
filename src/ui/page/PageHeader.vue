<script setup lang="ts">
import { ArrowLeft, Search } from '@lucide/vue'
import { inject } from 'vue'

import { OPEN_SEARCH } from './search-key'

/**
 * Title row of a page pushed over a section: back button, title, subtitle, trailing slot, and a
 * search button where the app keeps the search bar folded away (it does on pushed pages, to give
 * the content the height).
 */
defineProps<{ title: string }>()
const emit = defineEmits<{ back: [] }>()
const openSearch = inject(OPEN_SEARCH, null)
</script>

<template>
  <header class="flex min-h-11 items-center gap-2 px-3 py-1">
    <button
      type="button"
      aria-label="返回"
      title="返回（Esc）"
      class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground"
      @click="emit('back')"
    >
      <ArrowLeft class="size-4" />
    </button>
    <div class="min-w-0 flex-1">
      <h1 class="truncate text-base leading-5 font-semibold">{{ title }}</h1>
      <p
        v-if="$slots.subtitle"
        class="flex gap-1.5 text-2xs whitespace-nowrap text-subtle-foreground"
      >
        <slot name="subtitle" />
      </p>
    </div>
    <slot />
    <button
      v-if="openSearch"
      type="button"
      aria-label="搜尋"
      title="搜尋（/）"
      class="grid size-7 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground"
      @click="openSearch()"
    >
      <Search class="size-4" />
    </button>
  </header>
</template>
