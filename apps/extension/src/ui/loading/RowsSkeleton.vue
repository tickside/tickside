<script setup lang="ts">
import Skeleton from './Skeleton.vue'

/** Placeholder for a quote list: 44 px rows with a name block and two number columns. */
withDefaults(defineProps<{ rows?: number }>(), { rows: 8 })
</script>

<template>
  <ul class="divide-y border-y" aria-label="載入中">
    <li v-for="n in rows" :key="n" class="flex h-11 items-center gap-2 px-3">
      <div class="min-w-0 flex-1 space-y-1.5">
        <Skeleton class="h-3.5 w-16" />
        <Skeleton class="h-2.5 w-10" />
      </div>
      <Skeleton class="h-3.5 w-14" />
      <div class="w-16 space-y-1.5">
        <Skeleton class="ml-auto h-3 w-12" />
        <Skeleton class="ml-auto h-2.5 w-8" />
      </div>
    </li>
  </ul>
</template>
