<script setup lang="ts">
import { ArrowLeft, Search } from '@lucide/vue'
import { inject } from 'vue'

import { PAGE_SEARCH } from './search-key'

/**
 * Title row of a page pushed over a section: back button, title (with optional marks beside it),
 * subtitle, trailing slot, and a
 * search button where the app keeps the search bar folded away (the detail page).
 */
defineProps<{ title: string }>()
const emit = defineEmits<{ back: [] }>()
const search = inject(PAGE_SEARCH, null)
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
      <!-- Marks beside the title (the detail page's 注意、處置) keep their width; the title
           truncates, its hover has it whole. -->
      <div v-if="$slots.marks" class="flex min-w-0 items-center gap-1.5">
        <h1 class="truncate text-base leading-5 font-semibold" :title="title">{{ title }}</h1>
        <slot name="marks" />
      </div>
      <h1 v-else class="truncate text-base leading-5 font-semibold">{{ title }}</h1>
      <p
        v-if="$slots.subtitle"
        class="flex gap-1.5 text-2xs whitespace-nowrap text-subtle-foreground"
      >
        <slot name="subtitle" />
      </p>
    </div>
    <slot />
    <button
      v-if="search?.folded.value"
      type="button"
      aria-label="搜尋"
      title="搜尋（/）"
      class="grid size-7 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground"
      @click="search.open()"
    >
      <Search class="size-4" />
    </button>
  </header>
</template>
