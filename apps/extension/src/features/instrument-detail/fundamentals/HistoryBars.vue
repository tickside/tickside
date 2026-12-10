<script setup lang="ts">
import { computed } from 'vue'

import { barGeometry } from './fundamentals-format'

/**
 * Neutral bars for a company figure over time (monthly revenue, quarterly EPS), oldest first, on a
 * zero line. Revenue and earnings are not price moves, so no red or green (DESIGN.md
 * 「The Price-Only Red/Green Rule」); the bar the readout describes is darker. Reports the bar
 * under the pointer, like the sparklines.
 */
const props = defineProps<{
  values: readonly (number | null)[]
  /** The bar the readout above describes. */
  active: number
}>()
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
      :class="bar.index === active ? 'fill-foreground/70' : 'fill-foreground/20'"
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
