<script setup lang="ts">
import { computed } from 'vue'

import { formatCompact } from '@/ui/format'
import Tooltip from '@/ui/tooltip/Tooltip'

/**
 * 內盤 (sold into the bid) against 外盤 (bought at the ask) as shares of their sum: one line of
 * 11 px figures over a 4 px bar. Shown under the quote stats and, in a tall enough zone, under the
 * order book. B24's 盤差 (outside − inside, with the day's range) would grow from this bar.
 */
const props = defineProps<{ inside?: number | null; outside?: number | null; unit: string }>()

const pressure = computed(() => {
  const { inside, outside } = props
  if (inside == null || outside == null || inside + outside <= 0) return null
  const insideShare = inside / (inside + outside)
  return { inside, outside, insideShare, outsideShare: 1 - insideShare }
})
const percent = (ratio: number) => `${(ratio * 100).toFixed(1)}%`

/**
 * Only continuous trading has an aggressor; a call auction does not, and every vendor counts it
 * its own way (data-sources §1.3, measured 2026-12-09). The owner chose to explain, not adjust
 * (2026-12-10): there is no tick data to recount from.
 */
const HOW_COUNTED =
  '盤中依每筆成交的主動方：成交在賣價算外盤，在買價算內盤。開盤與收盤的集合競價沒有主動方，各家算法不同；' +
  '這裡是 Yahoo 的數字（台股實測：不含開盤競價，收盤競價大多算成外盤），所以收盤後外盤比會偏高。'
</script>

<template>
  <Tooltip v-if="pressure" :text="HOW_COUNTED">
    <div aria-label="內外盤">
      <div class="flex justify-between text-2xs">
        <span class="text-down">
          內盤 {{ formatCompact(pressure.inside) }} {{ unit }} · {{ percent(pressure.insideShare) }}
        </span>
        <span class="text-up">
          {{ percent(pressure.outsideShare) }} · {{ formatCompact(pressure.outside) }}
          {{ unit }} 外盤
        </span>
      </div>
      <div class="mt-1 flex h-1 gap-px overflow-hidden rounded-sm">
        <div class="bg-down" :style="{ width: percent(pressure.insideShare) }" />
        <div class="flex-1 bg-up" />
      </div>
    </div>
  </Tooltip>
</template>
