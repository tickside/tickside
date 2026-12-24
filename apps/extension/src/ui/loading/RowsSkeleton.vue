<script setup lang="ts">
import Skeleton from './Skeleton.vue'

/**
 * Placeholder for a market list (`QuoteRows`): the same header, already in words since the columns
 * are known, and 44 px rows with the same columns, so the list lands where the placeholder was.
 * `numbered` adds the rank column, `extraLabel` the fourth number column (排行's 成交量, a
 * sector's 成交張).
 */
withDefaults(
  defineProps<{ rows?: number; numbered?: boolean; extraLabel?: string; priceLabel?: string }>(),
  {
    rows: 8,
    numbered: false,
    extraLabel: undefined,
    priceLabel: '成交',
  },
)
</script>

<template>
  <div class="@container/list" aria-label="載入中" role="status">
    <div
      class="flex h-6 items-center gap-2 border-y px-3 text-2xs text-subtle-foreground"
      aria-hidden="true"
    >
      <div v-if="numbered" class="w-5 shrink-0" />
      <div class="min-w-0 flex-1">名稱</div>
      <div class="w-16 shrink-0 text-right @[22rem]/list:w-20">{{ priceLabel }}</div>
      <div class="w-16 shrink-0 text-right">漲跌</div>
      <div v-if="extraLabel" class="w-16 shrink-0 text-right">{{ extraLabel }}</div>
    </div>
    <ul class="divide-y" aria-hidden="true">
      <li v-for="n in rows" :key="n" class="flex h-11 items-center gap-2 px-3">
        <div v-if="numbered" class="flex w-5 shrink-0 justify-end">
          <Skeleton class="h-2.5 w-2.5" />
        </div>
        <div class="min-w-0 flex-1 space-y-1.5">
          <Skeleton class="h-3.5 w-20" />
          <Skeleton class="h-2.5 w-10" />
        </div>
        <div class="flex w-16 shrink-0 justify-end @[22rem]/list:w-20">
          <Skeleton class="h-3.5 w-12" />
        </div>
        <div class="w-16 shrink-0 space-y-1.5">
          <Skeleton class="ml-auto h-3 w-12" />
          <Skeleton class="ml-auto h-2.5 w-8" />
        </div>
        <div v-if="extraLabel" class="flex w-16 shrink-0 justify-end">
          <Skeleton class="h-3 w-10" />
        </div>
      </li>
    </ul>
  </div>
</template>
