<script setup lang="ts">
import { RadioGroupItem, RadioGroupRoot } from 'reka-ui'
import { computed, ref } from 'vue'

import {
  PATTERN_BY_ID,
  PATTERNS,
  type Pattern,
  type PatternGroup,
} from '@tickside/core/compute/patterns/patterns'
import Skeleton from '@/ui/loading/Skeleton.vue'
import SegmentedControl from '@/ui/segmented/SegmentedControl.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import PatternIcon from './PatternIcon.vue'
import { GROUPS } from './screen-choice'

/**
 * Every ready-made pattern with how many stocks are in it today: a group at a time, or all of
 * them under their groups. One tab stop, and the arrow keys go from one to the next, results
 * following.
 */
const model = defineModel<string>({ required: true })
defineProps<{
  counts: ReadonlyMap<string, number> | null
  /** There are none yet, but they are on their way. */
  counting: boolean
  /** What the counts are of, e.g. `12/28`. */
  day: string | null
}>()

const group = ref<PatternGroup | 'all'>(PATTERN_BY_ID.get(model.value)?.group ?? 'bottom')
const sections = computed(() =>
  GROUPS.flatMap(({ value, label }) =>
    value === 'all' || (group.value !== 'all' && group.value !== value)
      ? []
      : [{ id: value, label, patterns: PATTERNS.filter((one) => one.group === value) }],
  ),
)

const LEAN = { up: '通常看成偏多', down: '通常看成偏空', none: '不分多空' } as const
const hint = ({ name, side }: Pattern) => `${name}：${LEAN[side]}`
</script>

<template>
  <div>
    <SegmentedControl v-model="group" :options="GROUPS" label="型態分類" tight class="px-3" />
    <RadioGroupRoot v-model="model" aria-label="型態" class="px-1 pt-1">
      <div v-for="section in sections" :key="section.id">
        <h3 v-if="group === 'all'" class="px-2 pt-1.5 pb-0.5 text-2xs text-subtle-foreground">
          {{ section.label }}
        </h3>
        <div
          class="grid grid-cols-4 @[30rem]:grid-cols-6 @[38rem]:grid-cols-8"
          :class="group !== 'all' && section.patterns.length <= 6 && '@[38rem]:grid-cols-6'"
        >
          <Tooltip v-for="pattern in section.patterns" :key="pattern.id" :text="hint(pattern)">
            <RadioGroupItem
              :value="pattern.id"
              :aria-label="
                counts
                  ? `${pattern.name}，${day ?? ''} 有 ${counts.get(pattern.id) ?? 0} 檔`
                  : pattern.name
              "
              class="flex h-11 w-full min-w-0 flex-col items-center justify-center gap-0.5 rounded-md text-muted-foreground transition-colors hover:bg-accent focus-visible:outline-offset-[-2px] data-[state=checked]:bg-selected data-[state=checked]:text-foreground"
            >
              <span class="flex h-[18px] items-center gap-1">
                <PatternIcon :lines="pattern.icon" :width="28" />
                <Skeleton v-if="counting && !counts" class="h-2.5 w-4" />
                <span
                  v-else-if="counts"
                  class="min-w-4 text-left text-xs font-medium"
                  :class="counts.get(pattern.id) ? 'text-foreground' : 'text-subtle-foreground'"
                  >{{ counts.get(pattern.id) ?? 0 }}</span
                >
              </span>
              <span class="max-w-full truncate text-2xs">{{ pattern.name }}</span>
            </RadioGroupItem>
          </Tooltip>
        </div>
      </div>
    </RadioGroupRoot>
  </div>
</template>
