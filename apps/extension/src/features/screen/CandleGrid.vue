<script setup lang="ts">
import { computed } from 'vue'

import Tooltip from '@/ui/tooltip/Tooltip'

import CandleIcon from './CandleIcon.vue'
import ConditionNumbers from './ConditionNumbers.vue'
import { shownOf, type ConditionRow } from './condition-rows'
import PickButton from './PickButton.vue'
import { candleOf, conditionText, type ScreenCondition } from './screen-conditions'

/** The candlestick patterns, a press each, and the one number they share: how recent. */
const props = defineProps<{
  rows: readonly ConditionRow[]
  countOf: (condition: ScreenCondition) => number | null | undefined
}>()
const emit = defineEmits<{ pick: [key: string]; within: [days: number] }>()

/** What the number is read from: one picked, or any. */
const speaker = computed(() =>
  shownOf(props.rows.find((row) => row.picked !== null) ?? props.rows[0]!),
)
const cells = computed(() =>
  props.rows.map((row) => {
    const condition = shownOf(row)
    return {
      key: row.key,
      ...conditionText(condition),
      picked: row.picked !== null,
      candle: candleOf(condition.feature)!,
      count: props.countOf(condition)?.toLocaleString('en-US') ?? '–',
    }
  }),
)
const many = computed(() => cells.value.filter(({ picked }) => picked).length)
</script>

<template>
  <div class="px-3 py-1.5">
    <div class="flex items-center justify-between gap-2">
      <ConditionNumbers
        :condition="speaker"
        :picked="many > 0"
        name="K 棒型態"
        @change="emit('within', $event.slots['within']!)"
      />
      <span v-if="many > 1" class="text-2xs text-muted-foreground">選的 {{ many }} 種都要有</span>
    </div>
    <ul class="mt-1.5 grid grid-cols-2 gap-1 @[34rem]:grid-cols-4">
      <li v-for="cell in cells" :key="cell.key">
        <Tooltip :text="cell.detail">
          <PickButton
            :picked="cell.picked"
            class="flex h-9 w-full items-center gap-2"
            @click="emit('pick', cell.key)"
          >
            <CandleIcon :pattern="cell.candle" />
            <span class="min-w-0 flex-1 truncate text-left">{{ cell.name }}</span>
            <span class="text-2xs font-normal text-muted-foreground">{{ cell.count }}</span>
          </PickButton>
        </Tooltip>
      </li>
    </ul>
  </div>
</template>
