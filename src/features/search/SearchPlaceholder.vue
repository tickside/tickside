<script setup lang="ts">
import { Search } from '@lucide/vue'
</script>

<template>
  <!-- Same box as InstrumentSearch, shown for the few ms its chunk takes to load. -->
  <div
    class="flex h-8 items-center gap-2 rounded-md border border-transparent bg-surface-sunken px-2.5"
  >
    <Search class="size-4 shrink-0 text-subtle-foreground" />
    <span class="text-sm text-subtle-foreground">代號、名稱或美股 ticker</span>
  </div>
</template>
