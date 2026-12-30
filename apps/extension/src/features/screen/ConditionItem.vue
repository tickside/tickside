<script setup lang="ts">
import { computed, useId } from 'vue'

import { Button } from '@/ui/button'
import Skeleton from '@/ui/loading/Skeleton.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import CandleIcon from './CandleIcon.vue'
import CheckMark from './CheckMark.vue'
import ConditionNumbers from './ConditionNumbers.vue'
import type { Missing } from './company-data'
import type { ConditionRow } from './condition-rows'
import { candleOf, conditionText, type ScreenCondition } from './screen-conditions'

/**
 * One row of 條件頁: its name and how many stocks meet it by itself. A press picks it, and only then
 * its numbers open under it, and beside its count whether it is a must: a word, which a press
 * changes to the other. Only 加分 has a ground, being the exception.
 */
const props = defineProps<{
  row: ConditionRow
  /** `undefined` until counted, `null` where the days it takes are not there. */
  count: number | null | undefined
  /** More days are on their way. */
  loading: boolean
  /** What it takes besides closes: on its way, not to be had, or waiting for a yes to download. */
  missing?: Missing | undefined
}>()
const emit = defineEmits<{ toggle: []; change: [condition: ScreenCondition] }>()

const id = useId()
const text = computed(() => conditionText(props.row.condition))
const candle = computed(() => candleOf(props.row.condition.feature))
const stocks = computed(() => {
  const { count, row, loading, missing } = props
  if (count === undefined) return missing === 'failed' ? '—' : ''
  if (count !== null) return `${count.toLocaleString('en-US')} 檔`
  if (!row.picked) return '選了才算'
  if (missing === 'offered') return '還沒下載'
  return loading ? '補資料中' : '資料不足'
})
/** Picked, its own numbers say it, but for what a candlestick looks like. */
const hint = computed(() => {
  const missing = props.count === null && !props.row.picked && '需要更多天的資料，選了才會下載'
  const what = (!props.row.picked || candle.value !== null) && text.value.detail
  return [what, missing].filter(Boolean).join('。') || undefined
})
const bonus = computed(() => !!props.row.condition.bonus)
const role = computed(() =>
  bonus.value
    ? { name: '加分', other: '必要', hint: '沒符合也會列出，符合越多排越前面。按一下改成必要' }
    : { name: '必要', other: '加分', hint: '不符合就不列出。按一下改成加分' },
)
</script>

<template>
  <li class="relative">
    <Tooltip :text="hint">
      <button
        type="button"
        role="checkbox"
        :aria-checked="row.picked"
        :aria-controls="row.picked ? id : undefined"
        class="peer flex h-8 w-full items-center gap-2 px-3 text-left transition-colors hover:bg-accent focus-visible:outline-offset-[-2px]"
        @click="emit('toggle')"
      >
        <CheckMark :checked="row.picked" />
        <CandleIcon v-if="candle" :pattern="candle" />
        <span class="min-w-0 flex-1 truncate text-sm" :class="row.picked && 'font-medium'">{{
          text.name
        }}</span>
        <!-- The room of the button over it, which cannot be inside this one. -->
        <span v-if="row.picked" class="w-7 shrink-0" />
        <span
          class="shrink-0 text-right text-xs text-muted-foreground tabular-nums"
          :class="row.picked && 'min-w-14'"
          ><Skeleton v-if="!stocks && missing === 'coming'" class="h-2.5 w-10" />{{ stocks }}</span
        >
      </button>
    </Tooltip>
    <Tooltip v-if="row.picked" :text="role.hint">
      <Button
        variant="ghost"
        size="sm"
        :aria-label="`${text.name}：${role.name}，改成${role.other}`"
        class="absolute top-1 right-18.5 px-1.5 peer-hover:bg-accent-hover"
        :class="bonus ? 'bg-accent font-medium text-foreground hover:bg-accent-hover' : ''"
        @click="emit('change', { ...row.condition, bonus: !bonus })"
      >
        {{ role.name }}
      </Button>
    </Tooltip>
    <!-- Without numbers to change: what it means, on a line as high as one with them. -->
    <p
      v-if="row.picked && Object.keys(row.condition.slots).length === 0"
      :id="id"
      class="flex min-h-8 items-center pr-3 pb-2 pl-8.5 text-xs text-muted-foreground"
    >
      {{ text.detail }}
    </p>
    <!-- The one number of a candlestick fits beside its name where there is room. -->
    <ConditionNumbers
      v-else-if="row.picked"
      :id="id"
      :condition="row.condition"
      :class="
        candle
          ? 'pr-3 pb-2 pl-17.5 @[24.5rem]:absolute @[24.5rem]:top-1 @[24.5rem]:right-30 @[24.5rem]:p-0'
          : 'pr-3 pb-2 pl-8.5'
      "
      @change="emit('change', $event)"
    />
  </li>
</template>
