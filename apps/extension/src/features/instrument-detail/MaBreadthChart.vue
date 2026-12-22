<script setup lang="ts">
import { useElementSize } from '@vueuse/core'
import { computed, ref, useTemplateRef, watch } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { BreadthDay } from '@/queries/market-breadth'
import { formatPriceOf } from '@/ui/format'

import { datedIn, formatCount } from './chips/chips-format'
import { CHIPS_SUBHEADING } from './chips/grid'
import { aboveShare, breadthChart, formatShare, monthTicks } from './ma-breadth-view'

/**
 * The share of stocks above each average, day by day on a fixed 0–100% scale with 50% marked, and
 * above it the index itself over the same days, so a rising index on fewer and fewer stocks shows.
 * The averages wear the K 線 chart's colours for the same periods. Pointing at a day puts its
 * figures in the two rows above the chart, which hold their place without one.
 */
const props = defineProps<{
  days: readonly BreadthDay[]
  /** Trading days the width stands for, loaded or not. */
  slots: number
  periods: readonly number[]
  indexId: InstrumentId
  indexName: string
  closes: ReadonlyMap<string, number>
  year: string
  expanded: boolean
}>()

const LINES = [
  { stroke: 'stroke-series-1', swatch: 'bg-series-1', width: 1 },
  { stroke: 'stroke-series-3', swatch: 'bg-series-3', width: 1.5 },
  { stroke: 'stroke-series-4', swatch: 'bg-series-4', width: 1.5 },
] as const

const WIDTH = 100
/** In a half zone the chart, its rows and its axis fit the popup's 177 px together. */
const pane = computed(() =>
  props.expanded
    ? { indexBottom: 34, sharesTop: 48, height: 188 }
    : { indexBottom: 26, sharesTop: 38, height: 112 },
)
const height = computed(() => pane.value.height)

const closes = computed(() => props.days.map((day) => props.closes.get(day.date) ?? null))
const chart = computed(() =>
  breadthChart(props.days, closes.value, {
    slots: props.slots,
    width: WIDTH,
    index: [2, pane.value.indexBottom],
    shares: [pane.value.sharesTop, height.value - 2],
  }),
)
const middle = computed(() => (pane.value.sharesTop + height.value - 2) / 2)

const svg = useTemplateRef<SVGSVGElement>('svg')
const { width: svgWidth } = useElementSize(svg)
const ticks = computed(() =>
  monthTicks(props.days, props.slots, svgWidth.value > 0 ? 34 / svgWidth.value : 0.12),
)

/** By date: a day loaded meanwhile moves every index. */
const hoveredDate = ref<string | null>(null)
watch(
  () => props.indexId,
  () => (hoveredDate.value = null),
)
const hovered = computed(() => props.days.findIndex((day) => day.date === hoveredDate.value))
const day = computed(() => props.days[hovered.value] ?? null)
function onMove(event: PointerEvent) {
  const box = (event.currentTarget as SVGElement).getBoundingClientRect()
  if (box.width === 0) return
  const index = chart.value.dayAt((event.clientX - box.left) / box.width)
  hoveredDate.value = index === null ? null : (props.days[index]?.date ?? null)
}

const range = computed(() => {
  const [first, last] = [props.days[0], props.days.at(-1)]
  return first && last
    ? `${datedIn(first.date, props.year)}–${datedIn(last.date, props.year)}，${props.days.length} 天`
    : ''
})
const shareText = (of: BreadthDay | null | undefined, i: number) =>
  formatShare(aboveShare(of?.lines[i]))
const summary = computed(() => {
  const latest = props.days.at(-1)
  return (
    `站上均線比例走勢，${range.value}，虛線是 50%。最新一天` +
    props.periods.map((period, i) => `${period} 日線 ${shareText(latest, i)}`).join('、')
  )
})
</script>

<template>
  <div>
    <div class="flex h-7 items-center justify-between gap-2 pr-3">
      <h3 :class="CHIPS_SUBHEADING" class="h-auto shrink-0 pr-0">站上比例走勢</h3>
      <span v-if="day" class="truncate text-2xs">
        {{ datedIn(day.date, year) }} · {{ formatPriceOf(indexId, closes[hovered] ?? null)
        }}<template v-if="day.moves">
          · 漲 <span class="text-up">{{ formatCount(day.moves.up) }}</span> 跌
          <span class="text-down">{{ formatCount(day.moves.down) }}</span></template
        >
      </span>
      <span v-else class="truncate text-2xs text-subtle-foreground">{{ range }}</span>
    </div>
    <div class="flex h-5 items-center gap-4 px-3 text-2xs whitespace-nowrap">
      <span v-for="(period, i) in periods" :key="period" class="inline-flex items-center gap-1">
        <span
          class="h-0.5 w-2.5 shrink-0 rounded-full"
          :class="LINES[i]?.swatch"
          aria-hidden="true"
        />
        <span class="text-muted-foreground">{{ period }}日線</span>
        <!-- Its width is held, so the names stay put when a day is pointed at. -->
        <span class="inline-block w-7">{{ day ? shareText(day, i) : '' }}</span>
      </span>
    </div>
    <div class="flex gap-1.5 px-3" :style="{ height: `${height}px` }">
      <svg
        ref="svg"
        :viewBox="`0 0 ${WIDTH} ${height}`"
        preserveAspectRatio="none"
        class="h-full min-w-0 flex-1 overflow-visible"
        role="img"
        :aria-label="summary"
        @pointermove="onMove"
        @pointerleave="hoveredDate = null"
      >
        <!-- Takes the pointer between the lines, too. -->
        <rect :width="WIDTH" :height="height" fill="transparent" />
        <rect
          v-if="chart.loadedFrom > 0"
          :width="chart.loadedFrom"
          :height="height"
          class="fill-surface-sunken"
        />
        <line
          v-for="y in [pane.sharesTop, height - 2]"
          :key="y"
          x1="0"
          :y1="y"
          :x2="WIDTH"
          :y2="y"
          class="stroke-chart-grid"
          vector-effect="non-scaling-stroke"
        />
        <line
          x1="0"
          :y1="middle"
          :x2="WIDTH"
          :y2="middle"
          class="stroke-border-strong"
          stroke-dasharray="2 2"
          vector-effect="non-scaling-stroke"
        />
        <polyline
          v-for="(points, s) in chart.index"
          :key="`index-${s}`"
          :points="points"
          fill="none"
          class="stroke-foreground"
          stroke-width="1.25"
          stroke-linejoin="round"
          stroke-linecap="round"
          vector-effect="non-scaling-stroke"
        />
        <g v-for="(line, i) in chart.shares" :key="periods[i]" :class="LINES[i]?.stroke">
          <polyline
            v-for="(points, s) in line.segments"
            :key="s"
            :points="points"
            fill="none"
            :stroke-width="LINES[i]?.width"
            stroke-linejoin="round"
            stroke-linecap="round"
            vector-effect="non-scaling-stroke"
          />
          <!-- A dot of constant size: an average with a single day has nothing else to show. -->
          <line
            v-if="line.end"
            :x1="line.end.x"
            :y1="line.end.y"
            :x2="line.end.x"
            :y2="line.end.y"
            stroke-width="5"
            stroke-linecap="round"
            vector-effect="non-scaling-stroke"
          />
        </g>
        <line
          v-if="day"
          :x1="chart.x(hovered)"
          y1="0"
          :x2="chart.x(hovered)"
          :y2="height"
          class="stroke-chart-crosshair"
          vector-effect="non-scaling-stroke"
        />
      </svg>
      <div
        class="relative w-9 shrink-0 text-2xs leading-none text-subtle-foreground"
        aria-hidden="true"
      >
        <span class="absolute -translate-y-1/2" :style="{ top: `${pane.indexBottom / 2 + 1}px` }">{{
          indexName
        }}</span>
        <span class="absolute -translate-y-1/2" :style="{ top: `${pane.sharesTop}px` }">100%</span>
        <span class="absolute -translate-y-1/2" :style="{ top: `${middle}px` }">50%</span>
        <span class="absolute -translate-y-1/2" :style="{ top: `${height - 2}px` }">0%</span>
      </div>
    </div>
    <div class="relative mr-[3.375rem] ml-3 h-4 text-2xs text-subtle-foreground" aria-hidden="true">
      <span
        v-for="tick in ticks"
        :key="tick.at"
        class="absolute top-1 -translate-x-1/2 leading-none whitespace-nowrap"
        :style="{ left: `${tick.at * 100}%` }"
        >{{ tick.label }}</span
      >
    </div>
  </div>
</template>
