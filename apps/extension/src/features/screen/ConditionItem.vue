<script setup lang="ts">
import { X } from '@lucide/vue'
import { computed } from 'vue'

import Skeleton from '@/ui/loading/Skeleton.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import CandleIcon from './CandleIcon.vue'
import { candleOf, conditionText, type ScreenCondition } from './screen-conditions'
import type { Tally } from './use-tally'

/**
 * One condition picked: its name, what it asks in words and how many stocks meet it by itself. A
 * press has it adjusted at the bottom of the page; the row itself never changes its height for that.
 */
const props = defineProps<{
  condition: ScreenCondition
  tally: Tally
  /** Being adjusted, at the bottom of the page (`ConditionTuner`). */
  open: boolean
}>()
const emit = defineEmits<{ toggle: [event: MouseEvent]; remove: [] }>()

const text = computed(() => conditionText(props.condition))
const candle = computed(() => candleOf(props.condition.feature))
</script>

<template>
  <li
    class="flex items-center pr-1.5 transition-colors"
    :class="
      open
        ? 'bg-accent has-[[data-open]:hover]:bg-accent-hover'
        : 'has-[[data-open]:hover]:bg-accent'
    "
  >
    <button
      type="button"
      data-open
      :aria-expanded="open"
      :aria-controls="open ? 'condition-settings' : undefined"
      class="flex min-w-0 flex-1 items-center gap-3 py-1.5 pl-3 text-left focus-visible:outline-offset-[-2px]"
      @click="emit('toggle', $event)"
    >
      <span class="min-w-0 flex-1">
        <span class="flex h-5 items-center gap-1.5 text-sm">
          <span class="truncate font-medium" data-name>{{ text.name }}</span>
          <CandleIcon v-if="candle" :pattern="candle" class="-mx-1" />
          <span v-if="condition.bonus" class="shrink-0 text-xs text-muted-foreground">加分</span>
        </span>
        <span class="block text-xs text-pretty text-muted-foreground">{{ text.detail }}</span>
      </span>
      <Skeleton v-if="tally.waiting" class="h-2.5 w-6 shrink-0" />
      <Tooltip v-else :text="tally.count === '–' ? tally.hint : undefined">
        <span class="shrink-0 text-xs text-muted-foreground" data-count>{{ tally.count }}</span>
      </Tooltip>
    </button>
    <Tooltip text="拿掉">
      <button
        type="button"
        data-remove
        :aria-label="`拿掉「${text.name}」`"
        class="grid size-7 shrink-0 place-items-center rounded-md text-subtle-foreground transition-colors hover:text-foreground"
        :class="open ? 'hover:bg-accent-hover' : 'hover:bg-accent'"
        @click="emit('remove')"
      >
        <X class="size-3.5" />
      </button>
    </Tooltip>
  </li>
</template>
