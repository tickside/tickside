<script setup lang="ts">
import { computed } from 'vue'

import { CANDLE_SAMPLES } from './candle-icons'

/** A candlestick pattern as it looks, in the market's colours. */
const props = defineProps<{ pattern: string }>()

const [WIDTH, HEIGHT, STEP] = [28, 20, 7]
const candles = computed(() => {
  const sample = CANDLE_SAMPLES.get(props.pattern)
  const bars = sample?.bars.slice(sample.lead) ?? []
  const high = Math.max(...bars.map((bar) => bar[1]))
  const low = Math.min(...bars.map((bar) => bar[2]))
  // A single bar is not stretched to the full height: a small one has to look small.
  const span = Math.max(high - low, 9)
  const y = (price: number) =>
    1 + ((high + (span - (high - low)) / 2 - price) / span) * (HEIGHT - 2)
  const left = (WIDTH - (bars.length - 1) * STEP) / 2
  return bars.map(([open, top, bottom, close], i) => ({
    x: left + i * STEP,
    high: y(top),
    low: y(bottom),
    body: y(Math.max(open, close)),
    height: Math.max(1, Math.abs(y(open) - y(close))),
    up: close >= open,
  }))
})
</script>

<template>
  <svg
    :width="WIDTH"
    :height="HEIGHT"
    :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
    class="shrink-0"
    aria-hidden="true"
  >
    <g
      v-for="candle in candles"
      :key="candle.x"
      :class="candle.up ? 'text-up' : 'text-down'"
      fill="currentColor"
    >
      <rect :x="candle.x - 0.5" :y="candle.high" width="1" :height="candle.low - candle.high" />
      <rect :x="candle.x - 2" :y="candle.body" width="4" :height="candle.height" />
    </g>
  </svg>
</template>
