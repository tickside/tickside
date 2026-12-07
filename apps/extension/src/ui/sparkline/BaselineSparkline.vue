<script setup lang="ts">
import { computed, useId } from 'vue'

import { baselineGeometry, indexAt } from './baseline'

/**
 * A series against a dashed zero line, filled and stroked in the up colour above zero and the down
 * colour below: for a net position, red where it is net long and green where it is net short. Pure
 * SVG like `Sparkline`. Reports the point under the pointer and marks `highlight`, so several of
 * them can share one crosshair.
 */
const props = defineProps<{
  values: readonly number[]
  /** Index to mark with a vertical line (the shared crosshair). */
  highlight?: number | null
}>()
const emit = defineEmits<{ hover: [index: number | null] }>()

const WIDTH = 100
const HEIGHT = 24
const id = useId()

const geometry = computed(() => baselineGeometry(props.values, WIDTH, HEIGHT))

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
    <defs>
      <clipPath :id="`${id}-above`">
        <rect x="-1" y="-1" :width="WIDTH + 2" :height="geometry.zeroY + 1" />
      </clipPath>
      <clipPath :id="`${id}-below`">
        <rect x="-1" :y="geometry.zeroY" :width="WIDTH + 2" :height="HEIGHT - geometry.zeroY + 1" />
      </clipPath>
    </defs>
    <g :clip-path="`url(#${id}-above)`">
      <polygon :points="geometry.area" class="fill-up-soft" />
      <polyline
        :points="geometry.line"
        fill="none"
        class="stroke-up"
        stroke-width="1.25"
        stroke-linejoin="round"
        vector-effect="non-scaling-stroke"
      />
    </g>
    <g :clip-path="`url(#${id}-below)`">
      <polygon :points="geometry.area" class="fill-down-soft" />
      <polyline
        :points="geometry.line"
        fill="none"
        class="stroke-down"
        stroke-width="1.25"
        stroke-linejoin="round"
        vector-effect="non-scaling-stroke"
      />
    </g>
    <line
      x1="0"
      :y1="geometry.zeroY"
      :x2="WIDTH"
      :y2="geometry.zeroY"
      class="stroke-border-strong"
      stroke-dasharray="2 2"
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
