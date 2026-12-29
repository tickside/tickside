<script setup lang="ts">
import { Check, ChevronLeft, ChevronRight, Minus, Plus, X } from '@lucide/vue'
import { computed, nextTick, useTemplateRef } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { shortDate } from '@/features/instrument-detail/chips/chips-format'
import { drawnOf } from '@/features/patterns/pattern-text'
import { useRowActions } from '@/features/market/row-actions'
import { Button } from '@/ui/button'
import { FlagTag } from '@/ui/flag-tag'
import { formatPercent, formatPriceOf, trendClass } from '@/ui/format'
import Tooltip from '@/ui/tooltip/Tooltip'

import { firstShown, layoutChart } from './mini-chart'
import MiniChart from './MiniChart.vue'
import type { ChartRow } from './ScreenRows.vue'

/** The results one at a time with a large chart: ←→ go through them. */
const props = defineProps<{ row: ChartRow; index: number; total: number }>()
const emit = defineEmits<{
  go: [index: number]
  open: [id: InstrumentId]
  alike: [id: InstrumentId]
}>()

const { flags, inGroup, groupName, toggle } = useRowActions(() => [props.row])
const added = computed(() => inGroup.value.has(props.row.id))
const flag = computed(() => flags.value.get(props.row.id))
const from = computed(() =>
  props.row.bars ? firstShown(props.row.bars.close.length, props.row.match) : 0,
)
const unknown = computed(() => props.row.bonuses.filter(({ met }) => met === null).length)
const NOWHERE = { left: 0, right: 0, top: 0, bottom: 0 }
/** The figures the eye looks for on a chart without axes. */
const edges = computed(() => {
  const { bars, match, id } = props.row
  if (!bars) return null
  // As the chart takes them: a line along the highs may run above every bar.
  const { high, low } = layoutChart(bars, from.value, drawnOf(match), NOWHERE)
  return {
    high: formatPriceOf(id, high),
    low: formatPriceOf(id, low),
    first: shortDate(bars.date[from.value]!),
    last: shortDate(bars.date.at(-1)!),
  }
})
// ←→ work at once: opened by a press on a button of the bar above, which would keep the keyboard.
const next = useTemplateRef<InstanceType<typeof Button>>('next')
defineExpose({
  focus: () =>
    nextTick(() => (next.value?.$el as HTMLElement | undefined)?.focus({ preventScroll: true })),
})
const go = (step: number) => emit('go', (props.index + step + props.total) % props.total)
function onKeydown(event: KeyboardEvent) {
  if (event.altKey || event.metaKey || event.ctrlKey) return
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  event.preventDefault()
  go(event.key === 'ArrowRight' ? 1 : -1)
}
</script>

<template>
  <section aria-label="逐檔看圖" class="px-3 pt-2" @keydown="onKeydown">
    <div class="flex items-start gap-2">
      <div class="min-w-0 flex-1">
        <p class="truncate text-sm font-medium">{{ row.name }}</p>
        <p class="flex h-4 items-center gap-1 text-2xs whitespace-nowrap text-subtle-foreground">
          {{ row.id.slice(row.id.indexOf(':') + 1) }}
          <Tooltip v-if="flag" :text="flag.hint"><FlagTag :tag="flag.primary" /></Tooltip>
          <span v-if="row.note">{{ row.note }}</span>
        </p>
        <Tooltip v-if="row.stage" :text="row.stageHint">
          <p
            class="flex w-fit max-w-full items-center gap-1 text-2xs whitespace-nowrap"
            :class="row.far ? 'text-muted-foreground' : 'font-medium'"
          >
            <!-- As it is drawn on the chart. -->
            <svg width="14" height="2" class="shrink-0" aria-hidden="true">
              <path d="M0 1H14" stroke="currentColor" stroke-width="2" stroke-dasharray="5 3" />
            </svg>
            {{ row.stage }}
          </p>
        </Tooltip>
        <p v-if="row.bonus" class="truncate text-2xs text-subtle-foreground">
          <span class="font-medium text-foreground">{{ row.bonus }}</span
          ><template v-if="unknown > 0">，{{ unknown }} 項資料不足</template>
        </p>
      </div>
      <div class="text-right whitespace-nowrap" :class="trendClass(row.changeRatio)">
        <p class="text-base leading-[18px] font-semibold">
          <span
            :class="[
              row.limit === 'limit-up' &&
                '-mr-1 rounded-sm bg-limit-up px-1 text-limit-up-foreground',
              row.limit === 'limit-down' &&
                '-mr-1 rounded-sm bg-limit-down px-1 text-limit-down-foreground',
            ]"
            >{{ formatPriceOf(row.id, row.price) }}</span
          >
        </p>
        <p class="text-xs font-medium">{{ formatPercent(row.changeRatio) }}</p>
        <p class="text-2xs text-subtle-foreground">{{ row.turnoverHint }} {{ row.turnover }}</p>
      </div>
    </div>
    <!-- Above the chart, which may run on below the fold. Going through the stocks nothing moves: the
         order is the same, and what differs from one to the next is only the mark. -->
    <ul
      v-if="row.bonus"
      aria-label="加分條件"
      class="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-0.5 text-2xs whitespace-nowrap"
    >
      <Tooltip
        v-for="({ name, met }, i) in row.bonuses"
        :key="i"
        :text="met === null ? '資料不足，看不出符不符合' : undefined"
      >
        <li class="flex items-center gap-0.5" :class="!met && 'text-subtle-foreground'">
          <component
            :is="met ? Check : met === null ? Minus : X"
            class="size-3 shrink-0"
            aria-hidden="true"
          />
          <span class="sr-only">{{ met ? '符合' : met === null ? '資料不足' : '沒符合' }}</span
          >{{ name }}
        </li>
      </Tooltip>
    </ul>
    <div
      class="relative mt-2 pl-11"
      :class="
        row.bonus
          ? 'h-[clamp(12rem,calc(100vh-29rem),24rem)]'
          : 'h-[clamp(13rem,calc(100vh-26rem),24rem)]'
      "
    >
      <MiniChart v-if="row.bars" :bars="row.bars" :match="row.match" volume />
      <template v-if="edges">
        <span class="absolute top-0 left-0 text-2xs text-subtle-foreground">{{ edges.high }}</span>
        <span class="absolute bottom-[19%] left-0 text-2xs text-subtle-foreground">{{
          edges.low
        }}</span>
      </template>
    </div>
    <p
      v-if="edges"
      class="mt-1 flex justify-between gap-2 pl-11 text-2xs whitespace-nowrap text-subtle-foreground"
    >
      <span>{{ edges.first }}</span>
      <span class="truncate text-foreground">{{ row.chartHint }}</span>
      <span>{{ edges.last }}</span>
    </p>
    <!-- In view also where the chart runs on below the fold: the popup, reopened on this view. -->
    <div class="sticky bottom-0 flex flex-wrap items-center gap-0.5 bg-background pt-2 pb-3">
      <Tooltip text="上一檔（←）">
        <Button variant="outline" size="icon" aria-label="上一檔" @click="go(-1)">
          <ChevronLeft class="size-3.5" />
        </Button>
      </Tooltip>
      <span class="min-w-12 text-center text-xs text-muted-foreground" aria-live="polite"
        ><span class="sr-only">{{ row.name }}，</span>{{ index + 1 }}／{{ total }}</span
      >
      <Tooltip text="下一檔（→）">
        <Button ref="next" variant="outline" size="icon" aria-label="下一檔" @click="go(1)">
          <ChevronRight class="size-3.5" />
        </Button>
      </Tooltip>
      <span class="flex-1" />
      <Button
        v-if="row.bars"
        variant="ghost"
        size="sm"
        class="px-1.5 @[21rem]:px-2"
        @click="emit('alike', row.id)"
      >
        找像它的
      </Button>
      <Tooltip :text="added ? `移出「${groupName}」` : `加入「${groupName}」`">
        <Button
          variant="ghost"
          size="sm"
          class="px-1.5 @[21rem]:px-2"
          :aria-pressed="added"
          @click="toggle(row)"
        >
          <component :is="added ? Check : Plus" class="size-3.5" :class="added && 'text-primary'" />
          {{ added ? '已加入' : '加入' }}
        </Button>
      </Tooltip>
      <Button variant="ghost" size="sm" class="px-1.5 @[21rem]:px-2" @click="emit('open', row.id)"
        >看詳情</Button
      >
    </div>
  </section>
</template>
