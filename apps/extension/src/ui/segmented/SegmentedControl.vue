<script setup lang="ts" generic="T extends string">
import { RadioGroupItem, RadioGroupRoot } from 'reka-ui'

import { cn } from '../cn'

export interface SegmentOption<V> {
  value: V
  label: string
  disabled?: boolean
  /** How many are picked in it. Its room is kept at 0, so that no option moves as it changes. */
  count?: number
}

/**
 * One choice of a few, shown side by side (主題, 頻率, 類型): a reka radio group, so it is one
 * Tab stop and ←→ / ↑↓ move the choice, as radio buttons do.
 */
const model = defineModel<T>({ required: true })
defineProps<{
  options: readonly SegmentOption<T>[]
  /** Accessible name of the group, unless `labelledby` names an element that has it. */
  label?: string
  labelledby?: string
  /** For a row shared with other choices: narrower until the container has 22rem. */
  tight?: boolean
  class?: string
}>()
</script>

<template>
  <RadioGroupRoot
    v-model="model"
    :aria-label="label"
    :aria-labelledby="labelledby"
    :class="cn('flex flex-wrap gap-1', tight && 'gap-0.5 @[22rem]:gap-1', $props.class)"
  >
    <RadioGroupItem
      v-for="option in options"
      :key="option.value"
      :value="option.value"
      :disabled="option.disabled"
      :class="
        cn(
          'h-6 rounded-md px-2.5 text-xs whitespace-nowrap text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50 disabled:hover:bg-transparent data-[state=checked]:bg-accent data-[state=checked]:font-medium data-[state=checked]:text-foreground',
          tight && 'px-1.5 @[22rem]:px-2',
          option.count !== undefined && 'pr-1 @[22rem]:pr-1',
        )
      "
    >
      {{ option.label
      }}<span v-if="option.count !== undefined" class="ml-0.5 inline-block min-w-2 tabular-nums">{{
        option.count || ''
      }}</span>
    </RadioGroupItem>
  </RadioGroupRoot>
</template>
