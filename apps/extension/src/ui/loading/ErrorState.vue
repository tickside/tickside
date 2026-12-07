<script setup lang="ts">
import { RotateCw } from '@lucide/vue'

/** A failed load: what is missing, why (one line), and a retry. Centred in its box. */
defineProps<{ title: string; detail?: string }>()
const emit = defineEmits<{ retry: [] }>()
</script>

<template>
  <div
    role="alert"
    class="flex h-full flex-col items-center justify-center gap-1 px-3 py-6 text-center"
  >
    <p class="text-xs text-foreground">{{ title }}</p>
    <p v-if="detail" class="text-2xs text-muted-foreground">{{ detail }}</p>
    <button
      type="button"
      class="mt-1 inline-flex h-6 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
      @click="emit('retry')"
    >
      <RotateCw class="size-3.5" />重試
    </button>
  </div>
</template>
