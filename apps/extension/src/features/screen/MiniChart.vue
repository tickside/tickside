<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue'

import type { Bars } from '@tickside/core/compute/patterns/bars'
import type { PatternMatch } from '@tickside/core/compute/patterns/patterns'
import type { Stage } from '@tickside/core/compute/patterns/stage'
import { drawnOf } from '@/features/patterns/pattern-text'

import { paintInView } from './canvas-in-view'
import { firstShown, layoutChart, paintChart } from './mini-chart'

/** A stock's last bars with what was found drawn over them; the row or page around it says it. */
const props = withDefaults(
  defineProps<{
    bars: Bars
    match?: (Pick<PatternMatch, 'from' | 'lines'> & { stage?: Stage | null }) | null
    /** The first bar to show; by default a little before the shape begins. */
    from?: number
    /** The large one also has volume below. */
    volume?: boolean
    /** Free space at each side and above and below, in px. */
    inset?: number
  }>(),
  { match: null, from: undefined, volume: false, inset: 2 },
)

const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
let handle: ReturnType<typeof paintInView> | undefined
onMounted(() => {
  if (!canvas.value) return
  handle = paintInView(canvas.value, (context, { width, height }, palette) => {
    const { bars, match, volume, inset } = props
    const pricesEnd = volume ? height * 0.8 : height - inset
    const sides = { left: inset, right: width - inset }
    const layout = layoutChart(
      bars,
      props.from ?? firstShown(bars.close.length, match),
      drawnOf(match),
      { ...sides, top: volume ? 4 : inset, bottom: pricesEnd },
      volume ? { ...sides, top: height * 0.85, bottom: height } : null,
    )
    context.clearRect(0, 0, width, height)
    paintChart(context, layout, palette, height, volume ? 2 : 1.5)
  })
})
watch(
  () => [props.bars, props.match, props.from] as const,
  () => handle?.repaint(),
)
onBeforeUnmount(() => handle?.stop())
</script>

<template>
  <canvas ref="canvas" class="block h-full w-full" aria-hidden="true" />
</template>
