<script setup lang="ts">
import { computed } from 'vue'

import type { GroupBreadth } from '@tickside/core/compute/group-breadth'
import { formatPercent, trendClass } from '@/ui/format'
import Tooltip from '@/ui/tooltip/Tooltip'

import { breadthParts, MEAN_HINT, MEDIAN_HINT } from './group-summary'

/**
 * How a sector's or group's constituents move today: 漲跌家數 with 漲跌停, one up / flat / down bar,
 * and the equal-weighted mean and median (same anatomy as the detail page's 漲跌家數). The mean is
 * left out where the page's header already carries it (a group has no index).
 */
const props = defineProps<{
  breadth: GroupBreadth
  total: number
  showMean?: boolean
  /** Inside a section that already names it (the watchlist's 整組漲跌): no second landmark. */
  inSection?: boolean
}>()

const parts = computed(() => breadthParts(props.breadth))
const untraded = computed(() => Math.max(0, props.total - props.breadth.traded))
</script>

<template>
  <component
    :is="inSection ? 'div' : 'section'"
    :aria-label="inSection ? undefined : '整組漲跌'"
    class="px-3 pt-1 pb-2.5 text-xs"
  >
    <div class="flex items-baseline justify-between gap-2">
      <span class="text-up">
        上漲 <span class="font-semibold">{{ breadth.up }}</span>
        <span class="text-2xs"> 漲停 {{ breadth.limitUp }}</span>
      </span>
      <span class="text-muted-foreground">平盤 {{ breadth.flat }}</span>
      <span class="text-down">
        <span class="text-2xs">跌停 {{ breadth.limitDown }} </span>
        下跌 <span class="font-semibold">{{ breadth.down }}</span>
      </span>
    </div>
    <div class="mt-1.5 flex h-1 gap-px overflow-hidden rounded-sm bg-border" aria-hidden="true">
      <div class="bg-up" :style="{ width: parts.up }" />
      <div class="bg-border-strong" :style="{ width: parts.flat }" />
      <div class="bg-down" :style="{ width: parts.down }" />
    </div>
    <div class="mt-1.5 flex justify-between gap-2 text-2xs text-subtle-foreground">
      <span class="truncate">
        <template v-if="showMean">
          <Tooltip :text="MEAN_HINT">
            <span
              >簡單平均
              <span :class="trendClass(breadth.meanChange)">{{
                formatPercent(breadth.meanChange)
              }}</span></span
            >
          </Tooltip>
          ·
        </template>
        <Tooltip :text="MEDIAN_HINT">
          <span
            >中位數
            <span :class="trendClass(breadth.medianChange)">{{
              formatPercent(breadth.medianChange)
            }}</span></span
          >
        </Tooltip>
      </span>
      <Tooltip v-if="untraded > 0" text="今天還沒有成交，不算在漲跌家數與平均裡">
        <span class="shrink-0">未成交 {{ untraded }} 檔</span>
      </Tooltip>
    </div>
  </component>
</template>
