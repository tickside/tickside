<script setup lang="ts">
import { computed } from 'vue'

import type { MarketBreadth } from '@tickside/core/domain/fundamentals'

import Tooltip from '@/ui/tooltip/Tooltip'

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
const locked = (value: number | null) => (value === null ? '—' : count.format(value))
const LOCKED_HINT =
  '鎖漲停：只剩漲停價的委買、沒有人賣；鎖跌停：只剩跌停價的委賣。包含還沒成交的股票，所以可能比漲停、跌停家數多。收盤後是收盤時的家數'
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
      <div class="mt-1.5 flex justify-between gap-2 text-2xs text-subtle-foreground">
        <span>未成交 {{ count.format(breadth.noTrade) }} 家</span>
        <!-- Not a part of 漲停／跌停 (TPEx once had 6 locked down beside 4 limit-down), so it sits
             apart from those counts. -->
        <Tooltip
          v-if="breadth.lockedLimitUp !== null || breadth.lockedLimitDown !== null"
          :text="LOCKED_HINT"
        >
          <span>
            鎖漲停 <span class="text-up">{{ locked(breadth.lockedLimitUp) }}</span> · 鎖跌停
            <span class="text-down">{{ locked(breadth.lockedLimitDown) }}</span>
          </span>
        </Tooltip>
      </div>
    </div>
  </section>
</template>
