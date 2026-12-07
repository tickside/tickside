<script setup lang="ts">
import { computed } from 'vue'

import type { MarketBreadth } from '@tickside/core/domain/fundamentals'

/** 漲跌家數 of a headline index, with one bar split into up / unchanged / down. */
const props = defineProps<{ breadth: MarketBreadth }>()

const parts = computed(() => {
  const { up, down, unchanged } = props.breadth
  const total = Math.max(1, up + down + unchanged)
  return {
    up: `${(up / total) * 100}%`,
    unchanged: `${(unchanged / total) * 100}%`,
    down: `${(down / total) * 100}%`,
  }
})
const count = new Intl.NumberFormat('zh-TW')
</script>

<template>
  <section aria-labelledby="detail-breadth" class="border-t">
    <h2
      id="detail-breadth"
      class="flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground"
    >
      漲跌家數
    </h2>
    <div class="px-3 pb-3 text-xs">
      <div class="flex items-baseline justify-between gap-2">
        <span class="text-up">
          上漲 <span class="font-semibold">{{ count.format(breadth.up) }}</span>
          <span class="text-2xs"> 漲停 {{ count.format(breadth.limitUp) }}</span>
        </span>
        <span class="text-muted-foreground">平盤 {{ count.format(breadth.unchanged) }}</span>
        <span class="text-down">
          <span class="text-2xs">跌停 {{ count.format(breadth.limitDown) }} </span>
          下跌 <span class="font-semibold">{{ count.format(breadth.down) }}</span>
        </span>
      </div>
      <div class="mt-1.5 flex h-1 gap-px overflow-hidden rounded-sm" aria-hidden="true">
        <div class="bg-up" :style="{ width: parts.up }" />
        <div class="bg-border-strong" :style="{ width: parts.unchanged }" />
        <div class="flex-1 bg-down" />
      </div>
      <p class="mt-1.5 text-2xs text-subtle-foreground">
        未成交 {{ count.format(breadth.noTrade) }} 家
      </p>
    </div>
  </section>
</template>
