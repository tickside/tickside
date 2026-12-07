<script setup lang="ts">
import { computed } from 'vue'

/**
 * Minimal SVG line for list rows: no axes, no interaction, no chart library. The x axis is a time
 * range (`start`..`end`, epoch seconds) so a half-finished session only fills half the width.
 * Colour follows the last value against `baseline` (e.g. the previous close).
 */
const props = defineProps<{
  points: readonly { t: number; v: number }[]
  start: number
  end: number
  baseline?: number | null
  /**
   * Sign of the move that decides the colour. Defaults to last point vs `baseline`; pass the live
   * change so the line agrees with the price column when the bars lag the quote.
   */
  trend?: number | null
}>()

const trendOf = (move: number) => (move > 0 ? 'up' : move < 0 ? 'down' : 'flat')

const WIDTH = 100
const HEIGHT = 32
const PAD = 2

const geometry = computed(() => {
  const { points, start, end } = props
  if (points.length < 2 || end <= start) return null
  const values = points.map((p) => p.v)
  if (props.baseline != null) values.push(props.baseline)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const x = (t: number) => ((Math.min(Math.max(t, start), end) - start) / (end - start)) * WIDTH
  const y = (v: number) => PAD + (1 - (v - min) / span) * (HEIGHT - PAD * 2)
  const last = points.at(-1)!.v
  return {
    line: points.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' '),
    base: props.baseline == null ? null : y(props.baseline),
    trend: trendOf(props.trend ?? (props.baseline == null ? 0 : last - props.baseline)),
  }
})
</script>

<template>
  <svg
    v-if="geometry"
    :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
    preserveAspectRatio="none"
    class="h-full w-full overflow-visible"
    aria-hidden="true"
  >
    <line
      v-if="geometry.base !== null"
      x1="0"
      :y1="geometry.base"
      :x2="WIDTH"
      :y2="geometry.base"
      class="stroke-border-strong"
      stroke-dasharray="2 2"
      vector-effect="non-scaling-stroke"
    />
    <polyline
      :points="geometry.line"
      fill="none"
      :class="{
        'stroke-up': geometry.trend === 'up',
        'stroke-down': geometry.trend === 'down',
        'stroke-flat': geometry.trend === 'flat',
      }"
      stroke-width="1.25"
      stroke-linejoin="round"
      vector-effect="non-scaling-stroke"
    />
  </svg>
</template>
