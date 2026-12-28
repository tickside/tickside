<script setup lang="ts">
import { X } from '@lucide/vue'
import { computed, shallowRef } from 'vue'

import { Button } from '@/ui/button'
import Tooltip from '@/ui/tooltip/Tooltip'

import ConditionNumbers from './ConditionNumbers.vue'
import { shownOf, type ConditionRow } from './condition-rows'
import PickButton from './PickButton.vue'
import { conditionText, type ScreenCondition } from './screen-conditions'

/**
 * One row of 條件頁: the sentence with its numbers on the left, what to pick on the right (one, or
 * two opposites) with how many stocks each has by itself.
 */
const props = defineProps<{
  row: ConditionRow
  /** `undefined` until counted, `null` where it cannot be told. */
  countOf: (condition: ScreenCondition) => number | null | undefined
  /** With an × of its own, where rows are only those picked. */
  removable?: boolean
}>()
const UNTIL_PICKED = '選了才會補齊需要的天數，再算有幾檔'
const MISSING = '需要的天數還沒有齊，算不出有幾檔'
const emit = defineEmits<{
  pick: [side: number]
  change: [condition: ScreenCondition]
  remove: []
}>()

/**
 * A press on a side leaves the number just typed, and that alone picks the side: the click that
 * follows then means the same, not to let go of it.
 */
const before = shallowRef<number | null>()
function press(side: number) {
  const typed = before.value !== undefined && before.value !== side && props.row.picked === side
  before.value = undefined
  if (!typed) emit('pick', side)
}

const sides = computed(() =>
  props.row.sides.map(({ label, condition }, i) => {
    const count = props.countOf(condition)
    const { name, detail } = conditionText(condition)
    return {
      label,
      name,
      picked: props.row.picked === i,
      hint: [detail, count === null && (props.row.picked === i ? MISSING : UNTIL_PICKED)]
        .filter(Boolean)
        .join('。'),
      count: count?.toLocaleString('en-US') ?? '–',
      spoken: [label === name ? name : `${label}：${name}`, count != null && `${count} 檔`]
        .filter(Boolean)
        .join('，'),
    }
  }),
)
</script>

<template>
  <li class="flex items-center gap-2 px-3 py-1.5">
    <ConditionNumbers
      class="min-w-0 flex-1"
      :condition="shownOf(row)"
      :picked="row.picked !== null"
      @change="emit('change', $event)"
    />
    <div class="flex shrink-0 gap-1" @pointerdown="before = row.picked">
      <Tooltip v-for="(side, i) in sides" :key="side.label" :text="side.hint">
        <PickButton
          :picked="side.picked"
          :aria-label="side.spoken"
          class="flex h-9 min-w-12 flex-col items-center justify-center"
          @click="press(i)"
        >
          <span class="whitespace-nowrap">{{ side.label }}</span>
          <span class="text-2xs font-normal text-muted-foreground">{{ side.count }}</span>
        </PickButton>
      </Tooltip>
    </div>
    <template v-if="removable">
      <Tooltip v-if="row.picked !== null" :text="`移除「${sides[row.picked]!.name}」`">
        <Button
          variant="ghost"
          size="icon"
          class="-mr-1.5"
          :aria-label="`移除「${sides[row.picked]!.name}」`"
          @click="emit('remove')"
        >
          <X class="size-3.5" />
        </Button>
      </Tooltip>
      <span v-else class="-mr-1.5 size-6 shrink-0" />
    </template>
  </li>
</template>
