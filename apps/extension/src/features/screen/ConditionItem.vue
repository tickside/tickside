<script setup lang="ts">
import { computed, useId } from 'vue'

import Tooltip from '@/ui/tooltip/Tooltip'

import CandleIcon from './CandleIcon.vue'
import CheckMark from './CheckMark.vue'
import ConditionNumbers from './ConditionNumbers.vue'
import type { ConditionRow } from './condition-rows'
import { candleOf, conditionText, type ScreenCondition } from './screen-conditions'

/**
 * One row of 條件頁: its name and how many stocks meet it by itself. A press picks it, and only then
 * its numbers open under it.
 */
const props = defineProps<{
  row: ConditionRow
  /** `undefined` until counted, `null` where the days it takes are not there. */
  count: number | null | undefined
  /** More days are on their way. */
  loading: boolean
}>()
const emit = defineEmits<{ toggle: []; change: [condition: ScreenCondition] }>()

const id = useId()
const text = computed(() => conditionText(props.row.condition))
const candle = computed(() => candleOf(props.row.condition.feature))
const stocks = computed(() => {
  const { count, row, loading } = props
  if (count === undefined) return ''
  if (count !== null) return `${count.toLocaleString('en-US')} 檔`
  if (!row.picked) return '選了才算'
  return loading ? '補資料中' : '資料不足'
})
/** Picked, its own numbers say it, but for what a candlestick looks like. */
const hint = computed(() => {
  const missing = props.count === null && !props.row.picked && '需要更多天的資料，選了才會下載'
  const what = (!props.row.picked || candle.value !== null) && text.value.detail
  return [what, missing].filter(Boolean).join('。') || undefined
})
</script>

<template>
  <li class="relative">
    <Tooltip :text="hint">
      <button
        type="button"
        role="checkbox"
        :aria-checked="row.picked"
        :aria-controls="row.picked ? id : undefined"
        class="flex h-8 w-full items-center gap-2 px-3 text-left transition-colors hover:bg-accent focus-visible:outline-offset-[-2px]"
        @click="emit('toggle')"
      >
        <CheckMark :checked="row.picked" />
        <CandleIcon v-if="candle" :pattern="candle" />
        <span class="min-w-0 flex-1 truncate text-sm" :class="row.picked && 'font-medium'">{{
          text.name
        }}</span>
        <span class="shrink-0 text-xs text-muted-foreground tabular-nums">{{ stocks }}</span>
      </button>
    </Tooltip>
    <!-- The one number of a candlestick fits beside its name where there is room. -->
    <ConditionNumbers
      v-if="row.picked"
      :id="id"
      :condition="row.condition"
      :class="
        candle
          ? 'pr-3 pb-2 pl-17.5 @[23rem]:absolute @[23rem]:top-1 @[23rem]:right-19 @[23rem]:p-0'
          : 'pr-3 pb-2 pl-8.5'
      "
      @change="emit('change', $event)"
    />
  </li>
</template>
