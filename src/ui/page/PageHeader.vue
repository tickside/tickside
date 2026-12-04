<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue'

/** Title row of a page pushed over a section: back button, title, subtitle, trailing slot. */
defineProps<{ title: string }>()
const emit = defineEmits<{ back: [] }>()
</script>

<template>
  <header class="flex min-h-13 items-center gap-2 px-3 py-2">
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
      <h1 class="truncate text-base font-semibold">{{ title }}</h1>
      <p
        v-if="$slots.subtitle"
        class="flex gap-1.5 text-2xs whitespace-nowrap text-subtle-foreground"
      >
        <slot name="subtitle" />
      </p>
    </div>
    <slot />
  </header>
</template>
