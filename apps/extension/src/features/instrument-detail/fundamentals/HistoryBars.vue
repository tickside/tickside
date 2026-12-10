<script setup lang="ts">
import { computed } from 'vue'

import { barGeometry, type Trend } from './fundamentals-format'

/**
 * Bars for a company figure over time (monthly revenue, quarterly EPS), oldest first, on a zero
 * line. Each bar takes the colour of its year-over-year change (owner 2026-12-10), translucent
 * like volume bars; the bar the readout describes is solid. Without a change it stays neutral.
 * Reports the bar under the pointer, like the sparklines.
 */
const props = defineProps<{
  values: readonly (number | null)[]
  /** Each bar's year-over-year trend, aligned with `values`. */
  trends: readonly Trend[]
  /** The bar the readout above describes. */
  active: number
}>()

const FILL = {
  up: { rest: 'fill-volume-up', active: 'fill-up' },
  down: { rest: 'fill-volume-down', active: 'fill-down' },
  none: { rest: 'fill-foreground/20', active: 'fill-foreground/70' },
} as const
const fillOf = (index: number) =>
  FILL[props.trends[index] ?? 'none'][index === props.active ? 'active' : 'rest']
const emit = defineEmits<{ hover: [index: number | null] }>()

const WIDTH = 100
const HEIGHT = 40

const geometry = computed(() => barGeometry(props.values, WIDTH, HEIGHT))

function onMove(event: PointerEvent) {
  const box = (event.currentTarget as SVGElement).getBoundingClientRect()
  if (box.width === 0) return
  // Bars fill slots, so the slot under the pointer (not the nearest point, as in the sparklines).
  const slot = Math.floor(((event.clientX - box.left) / box.width) * props.values.length)
  emit('hover', Math.min(props.values.length - 1, Math.max(0, slot)))
}
</script>

<template>
  <svg
    :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
    preserveAspectRatio="none"
    class="h-full w-full overflow-visible"
    @pointermove="onMove"
    @pointerleave="emit('hover', null)"
  >
    <rect
      v-for="bar in geometry.bars"
      :key="bar.index"
      :x="bar.x"
      :y="bar.y"
      :width="bar.width"
      :height="Math.max(bar.height, 0.4)"
      :class="fillOf(bar.index)"
    />
    <line
      x1="0"
      :y1="geometry.zeroY"
      :x2="WIDTH"
      :y2="geometry.zeroY"
      class="stroke-border-strong"
      vector-effect="non-scaling-stroke"
    />
  </svg>
</template>
