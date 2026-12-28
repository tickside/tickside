<script setup lang="ts">
import { computed } from 'vue'

import type { Drawing } from '@tickside/core/compute/patterns/outline'

/** Lines in 0–1 as a small icon in the colour of the text. */
const props = withDefaults(
  defineProps<{ lines: readonly Drawing[]; width?: number; height?: number }>(),
  { width: 32, height: 18 },
)
const PAD = 1.5
const path = computed(() =>
  props.lines
    .map((line) =>
      line
        .map(([x, y], k) => {
          const across = PAD + x * (props.width - 2 * PAD)
          const down = props.height - PAD - y * (props.height - 2 * PAD)
          return `${k === 0 ? 'M' : 'L'}${across.toFixed(1)} ${down.toFixed(1)}`
        })
        .join(''),
    )
    .join(''),
)
</script>

<template>
  <svg :width="width" :height="height" :viewBox="`0 0 ${width} ${height}`" aria-hidden="true">
    <path
      :d="path"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linejoin="round"
      stroke-linecap="round"
    />
  </svg>
</template>
