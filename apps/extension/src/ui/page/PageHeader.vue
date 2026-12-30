<script setup lang="ts">
import { ArrowLeft, Search } from '@lucide/vue'
import { inject, useTemplateRef } from 'vue'

import Tooltip from '../tooltip/Tooltip'

import { PAGE_SEARCH } from './search-key'
import { usePageHeaderOffset } from './header-offset'

/**
 * Title row of a page pushed over a section: back button, title (with optional marks beside it,
 * or a `title` slot that replaces its text, e.g. with a switcher), subtitle, trailing slot, and a
 * search button where the app keeps the search bar folded away (the detail page). A `field` slot
 * stands in the title's place while something is typed there (選股條件's own search).
 *
 * Sticky at the top of the scroll region, so a long list keeps its way back. Its height is
 * published as `--page-header-height` on that region (`header-offset.ts`): list headers stick
 * under it, and the region's scroll padding keeps a focused row out from under it.
 */
defineProps<{ title: string }>()
const emit = defineEmits<{ back: [] }>()
const search = inject(PAGE_SEARCH, null)
usePageHeaderOffset(useTemplateRef<HTMLElement>('header'))
</script>

<template>
  <header
    ref="header"
    class="sticky top-0 z-10 flex min-h-11 items-center gap-2 bg-background px-3 py-1"
  >
    <Tooltip text="返回（Esc）">
      <button
        type="button"
        aria-label="返回"
        class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground"
        @click="emit('back')"
      >
        <ArrowLeft class="size-4" />
      </button>
    </Tooltip>
    <div v-if="$slots.field" class="min-w-0 flex-1">
      <h1 class="sr-only">{{ title }}</h1>
      <slot name="field" />
    </div>
    <div v-else class="min-w-0 flex-1">
      <!-- Marks beside the title (the detail page's 注意、處置) keep their width; the title
           truncates, its hover has it whole. -->
      <div v-if="$slots.marks" class="flex min-w-0 items-center gap-1.5">
        <Tooltip :text="title">
          <h1 class="truncate text-base leading-5 font-semibold">{{ title }}</h1>
        </Tooltip>
        <slot name="marks" />
      </div>
      <h1 v-else class="truncate text-base leading-5 font-semibold">
        <slot name="title">{{ title }}</slot>
      </h1>
      <p
        v-if="$slots.subtitle"
        class="flex gap-1.5 overflow-hidden text-2xs whitespace-nowrap text-subtle-foreground"
      >
        <slot name="subtitle" />
      </p>
    </div>
    <slot />
    <Tooltip v-if="search?.folded.value && !search.own.value" text="搜尋（/）">
      <button
        type="button"
        aria-label="搜尋"
        class="grid size-7 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground"
        @click="search.open()"
      >
        <Search class="size-4" />
      </button>
    </Tooltip>
  </header>
</template>
