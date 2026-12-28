<script setup lang="ts">
import { cn } from '@/ui/cn'

/**
 * A press picks it, another lets go: a side of a condition, a candlestick, an industry. Those that
 * can be picked along with others are framed; the `only` one of its kind looks as a tab does.
 */
defineProps<{ picked: boolean; only?: boolean; class?: string }>()
</script>

<template>
  <button
    type="button"
    :aria-pressed="picked"
    :class="
      cn(
        'min-w-0 rounded-md px-2 text-xs transition-colors',
        !picked && 'hover:bg-accent',
        picked && only && 'bg-accent font-medium hover:bg-accent-hover',
        picked &&
          !only &&
          'bg-selected font-medium ring-1 ring-primary ring-inset hover:bg-primary/20',
        $props.class,
      )
    "
  >
    <slot />
  </button>
</template>
