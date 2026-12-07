<script setup lang="ts">
import { computed } from 'vue'

import { indexAt } from './baseline'
import { lineGeometry } from './line'

/**
 * A neutral line against a dashed reference level, for a figure that has no up or down reading
 * (a put/call ratio against 100%, a holding ratio against its first week). Pure SVG like
 * `BaselineSparkline`; a `null` value breaks the line (the source has no figure there). Reports
 * the point under the pointer and marks `highlight` with the crosshair. Import this file directly,
 * not from the folder index, so it stays out of the popup's first chunk.
 */
const props = defineProps<{
  values: readonly (number | null)[]
  reference: number
  /** The smallest range the height stands for (`lineGeometry`'s `minSpan`). */
  minSpan?: number
  highlight?: number | null
}>()
const emit = defineEmits<{ hover: [index: number | null] }>()

const WIDTH = 100
const HEIGHT = 40

const geometry = computed(() =>
  lineGeometry(props.values, WIDTH, HEIGHT, props.reference, 1, props.minSpan),
)

function onMove(event: PointerEvent) {
  const box = (event.currentTarget as SVGElement).getBoundingClientRect()
  if (box.width === 0) return
  emit('hover', indexAt((event.clientX - box.left) / box.width, props.values.length))
}
</script>

<template>
  <svg
    v-if="geometry"
    :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
    preserveAspectRatio="none"
    class="h-full w-full overflow-visible"
    @pointermove="onMove"
    @pointerleave="emit('hover', null)"
  >
    <line
      x1="0"
      :y1="geometry.referenceY"
      :x2="WIDTH"
      :y2="geometry.referenceY"
      class="stroke-border-strong"
      stroke-dasharray="2 2"
      vector-effect="non-scaling-stroke"
    />
    <polyline
      v-for="(points, i) in geometry.segments"
      :key="i"
      :points="points"
      fill="none"
      class="stroke-foreground"
      stroke-width="1.25"
      stroke-linejoin="round"
      stroke-linecap="round"
      vector-effect="non-scaling-stroke"
    />
    <line
      v-if="highlight != null"
      :x1="geometry.x(highlight)"
      y1="0"
      :x2="geometry.x(highlight)"
      :y2="HEIGHT"
      class="stroke-chart-crosshair"
      vector-effect="non-scaling-stroke"
    />
  </svg>
</template>
