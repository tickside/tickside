<script setup lang="ts">
import { Check } from '@lucide/vue'
import { computed } from 'vue'

import { cn } from '@/ui/cn'
import Tooltip from '@/ui/tooltip/Tooltip'

import CandleIcon from './CandleIcon.vue'
import {
  candleOf,
  catalogueWith,
  conditionText,
  isSame,
  type ScreenCondition,
} from './screen-conditions'

/**
 * Every condition 選股 offers, all in view: opposites side by side, a press picks or drops one.
 * One picked keeps the numbers it was given; one renamed by them (在 100 日線之上) has its own place.
 */
const props = defineProps<{ chosen: readonly ScreenCondition[] }>()
const emit = defineEmits<{ toggle: [condition: ScreenCondition] }>()

// As it was opened: dropping one must not move the others from under the pointer.
const sections = catalogueWith(props.chosen)
const view = computed(() =>
  sections.map(({ title, entries }) => ({
    title,
    entries: entries.map((entry) => {
      const picked = props.chosen.find((one) => isSame(one, entry))
      return {
        entry,
        ...conditionText(picked ?? entry),
        candle: candleOf(entry.feature),
        on: picked !== undefined,
      }
    }),
  })),
)
</script>

<template>
  <div class="px-1 pb-1">
    <section v-for="section in view" :key="section.title" :aria-label="section.title">
      <h3 class="px-2 pt-2 pb-0.5 text-2xs text-subtle-foreground">{{ section.title }}</h3>
      <div class="grid grid-cols-2">
        <Tooltip v-for="item in section.entries" :key="item.name" :text="item.detail">
          <button
            type="button"
            role="checkbox"
            :aria-checked="item.on"
            class="flex h-7 min-w-0 items-center gap-2 rounded-md px-2 text-left text-sm transition-colors hover:bg-accent"
            :class="item.on && 'font-medium'"
            @click="emit('toggle', item.entry)"
          >
            <span
              :class="
                cn(
                  'grid size-3.5 shrink-0 place-items-center rounded-sm border',
                  item.on
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border-strong bg-background',
                )
              "
              aria-hidden="true"
            >
              <Check v-if="item.on" class="size-3" :stroke-width="3" />
            </span>
            <CandleIcon v-if="item.candle" :pattern="item.candle" class="-ml-1" />
            <span class="truncate">{{ item.name }}</span>
          </button>
        </Tooltip>
      </div>
    </section>
  </div>
</template>
