<script setup lang="ts">
import { Maximize2, Minimize2 } from '@lucide/vue'
import type { UTCTimestamp } from 'lightweight-charts'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'

import type { CandlePeriod } from '@tickside/core/domain/candle'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf } from '@tickside/core/domain/market'
import { useCandles } from '@/queries/candles'
import { useSettings } from '@/stores/settings'
import { useUi } from '@/stores/ui'
import CandleChart, { type ChartPane, type PaneBox } from '@/ui/chart/CandleChart.vue'
import { marketTimeFormat } from '@/ui/chart/time'
import { cn } from '@/ui/cn'
import { formatPriceOf, priceFormatterOf, trendClass } from '@/ui/format'
import Spinner from '@/ui/loading/Spinner.vue'
import { describeFailure } from '@/queries/errors'
import ErrorState from '@/ui/loading/ErrorState.vue'

import IndicatorMenu from './IndicatorMenu.vue'
import {
  DEFAULT_MAIN_WEIGHT,
  paneLayout,
  resolveOverlays,
  resolvePanes,
  type LegendLine,
  type ResolvedPane,
} from './indicators'
import PaneMenu from './PaneMenu.vue'

/**
 * Candles with overlays and a stack of indicator panes that the user adds, reorders, swaps and
 * resizes (dragging a divider); the layout is synced in settings. Legends sit over each pane.
 * The panel fills the height it is given.
 */
const props = defineProps<{
  instrumentId: InstrumentId
  /** Name and price, shown over the chart while maximized (the header is hidden then). */
  summary?: { name: string; price: string; change: string; tone: string }
}>()
/** Maximized: the detail page hides its header and tabs so the chart takes the height. */
const maximized = defineModel<boolean>('maximized', { default: false })

// Native Yahoo periods (data-sources.md §2.1). Minute ranges reach back 1 week to ~3.5 months.
const PERIODS: { label: string; period: CandlePeriod }[] = [
  { label: '5分', period: '5m' },
  { label: '15分', period: '15m' },
  { label: '60分', period: '60m' },
  { label: '日', period: 'd' },
  { label: '週', period: 'w' },
  { label: '月', period: 'm' },
]

const ui = useUi()
const period = computed(
  () => PERIODS.find((p) => p.period === ui.state.value.chartPeriod)?.period ?? 'd',
)
const minuteBars = computed(() => period.value.endsWith('m') && period.value !== 'm')

const candles = useCandles(() => [props.instrumentId], period)
// While another period loads, placeholder data belongs to the previous period: show nothing.
const bars = computed(() =>
  candles.isPlaceholderData.value ? [] : (candles.data.value?.[props.instrumentId] ?? []),
)
const market = computed(() => marketOf(props.instrumentId))
const priceFormatter = computed(() => priceFormatterOf(props.instrumentId))
const price = (value: number | null | undefined) => formatPriceOf(props.instrumentId, value)

// Only the indicators that are switched on are computed.
const settings = useSettings()
const overlayDefs = computed(() => resolveOverlays(settings.settings.value?.chartOverlays ?? null))
const paneDefs = computed(() => resolvePanes(settings.settings.value?.chartPanes ?? null))
const mainWeight = computed(() => settings.settings.value?.chartMainWeight ?? DEFAULT_MAIN_WEIGHT)
const overlays = computed(() => overlayDefs.value.flatMap((def) => def.compute(bars.value)))
const panes = computed(() =>
  paneDefs.value.map(
    ({ def, weight }): ChartPane & { lines: LegendLine[]; resolved: ResolvedPane } => ({
      key: def.id,
      lines: def.compute(bars.value),
      range: def.range,
      levels: def.levels,
      weight,
      resolved: { def, weight },
    }),
  ),
)

function savePanes(next: ReturnType<typeof paneLayout.add>) {
  settings.set('chartPanes', next)
}
function onResize(weights: number[]) {
  const [main, ...rest] = weights
  if (main) settings.set('chartMainWeight', main)
  savePanes(paneLayout.reweigh(paneDefs.value, rest))
}

// Legends follow the crosshair; without one they show the latest bar.
const hovered = ref<number | null>(null)
watch([() => props.instrumentId, period], () => (hovered.value = null))
const legendIndex = computed(() => hovered.value ?? bars.value.length - 1)
const legendBar = computed(() => bars.value[legendIndex.value])
const legendTime = computed(() => {
  const bar = legendBar.value
  if (!bar) return ''
  return marketTimeFormat(market.value.timeZone, minuteBars.value).timeFormatter(
    bar.time as UTCTimestamp,
  )
})
const legendFields = computed(() => {
  const bar = legendBar.value
  if (!bar) return []
  // Coloured against the previous close, like the quote stats.
  const previous = bars.value[legendIndex.value - 1]?.close ?? bar.open
  const tone = (value: number) => trendClass(value - previous)
  return [
    { label: '開', value: price(bar.open), tone: tone(bar.open) },
    { label: '高', value: price(bar.high), tone: tone(bar.high) },
    { label: '低', value: price(bar.low), tone: tone(bar.low) },
    { label: '收', value: price(bar.close), tone: tone(bar.close) },
  ]
})
// Moving-average deductions describe the next bar, so they are shown for the latest bar only;
// while hovering they keep their space (invisible) so the legend does not reflow.
const latestClose = computed(() => bars.value.at(-1)?.close ?? null)
const showDeduction = computed(() => hovered.value === null)
const valueAt = (values: readonly (number | null)[]) => values[legendIndex.value] ?? null
const formatPaneValue = (pane: ResolvedPane, value: number | null) =>
  value === null ? '—' : (pane.def.format ?? ((n: number) => n.toFixed(2)))(value)

// Pane positions come from the chart; the main legend's height is kept free above the candles.
const boxes = shallowRef<PaneBox[]>([])
const mainLegend = useTemplateRef<HTMLElement>('mainLegend')
// The reserved height only grows while the width and the set of overlays stay the same: the
// legend reflows as the crosshair moves (other values, other widths), and following it would
// make the candles jump up and down.
const legendHeight = ref(0)
let reservedFor = ''
let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    const height = Math.ceil(entry?.contentRect.height ?? 0)
    const key = `${Math.round(entry?.contentRect.width ?? 0)}|${maximized.value}|${overlays.value.map((l) => l.id).join()}`
    legendHeight.value = key === reservedFor ? Math.max(legendHeight.value, height) : height
    reservedFor = key
  })
  if (mainLegend.value) observer.observe(mainLegend.value)
})
onBeforeUnmount(() => observer?.disconnect())

const tab = (active: boolean) =>
  cn(
    'h-6 rounded-md px-2 text-xs transition-colors',
    active
      ? 'bg-accent font-medium text-foreground'
      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
  )
</script>

<template>
  <section class="flex min-h-0 flex-1 flex-col" aria-label="技術線圖">
    <nav class="flex h-10 shrink-0 items-center gap-1 px-3" aria-label="週期">
      <button
        v-for="p in PERIODS"
        :key="p.period"
        type="button"
        :aria-pressed="p.period === period"
        :class="tab(p.period === period)"
        @click="ui.set('chartPeriod', p.period)"
      >
        {{ p.label }}
      </button>
      <div class="flex-1" />
      <IndicatorMenu />
      <button
        type="button"
        :aria-pressed="maximized"
        :aria-label="maximized ? '還原' : '最大化'"
        :title="maximized ? '還原（Esc）' : '最大化'"
        class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground"
        @click="maximized = !maximized"
      >
        <Minimize2 v-if="maximized" class="size-3.5" />
        <Maximize2 v-else class="size-3.5" />
      </button>
    </nav>

    <div class="relative min-h-72 flex-1 border-t">
      <CandleChart
        v-if="bars.length > 0"
        :key="period"
        class="absolute inset-0"
        :bars="bars"
        :overlays="overlays"
        :panes="panes"
        :main-weight="mainWeight"
        :time-zone="market.timeZone"
        :intraday="minuteBars"
        :format-price="priceFormatter"
        :view-key="`${instrumentId}:${period}`"
        :top-inset="legendHeight"
        @hover="hovered = $event"
        @layout="boxes = $event"
        @resize="onResize"
      />
      <Spinner v-else-if="candles.isFetching.value" class="absolute inset-0" />
      <ErrorState
        v-else-if="candles.isError.value"
        class="absolute inset-0"
        title="無法取得 K 線"
        :detail="describeFailure(candles.error.value, candles.dataUpdatedAt.value)"
        @retry="candles.refetch()"
      />
      <p
        v-else
        class="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground"
      >
        尚無 K 線資料
      </p>

      <!-- Legends over the panes; only the pane menus take pointer events. -->
      <div
        v-show="bars.length > 0"
        ref="mainLegend"
        class="pointer-events-none absolute inset-x-0 top-0 z-[3] pt-1 pr-14 pl-3 text-2xs"
      >
        <div v-if="maximized && summary" class="flex items-baseline gap-2 pb-0.5 text-xs">
          <span class="font-medium text-foreground">{{ summary.name }}</span>
          <span class="font-semibold" :class="summary.tone">{{ summary.price }}</span>
          <span :class="summary.tone">{{ summary.change }}</span>
        </div>
        <div class="flex flex-wrap gap-x-2 whitespace-nowrap">
          <span class="text-subtle-foreground">{{ legendTime }}</span>
          <span v-for="field in legendFields" :key="field.label" class="inline-flex gap-1">
            <span class="text-subtle-foreground">{{ field.label }}</span>
            <span :class="field.tone">{{ field.value }}</span>
          </span>
        </div>
        <div class="flex flex-wrap gap-x-3 whitespace-nowrap">
          <!-- Series colour on a line swatch, text in neutrals: series colours as 11 px text fall
               to 2.7:1 in the light theme (design review F12). -->
          <span v-for="line in overlays" :key="line.id" class="inline-flex items-center gap-1">
            <span
              class="h-0.5 w-2.5 shrink-0 rounded-full"
              :style="{ background: `var(${line.color})` }"
              aria-hidden="true"
            />
            <span class="text-muted-foreground">{{ line.label }}</span>
            <span>{{ price(valueAt(line.values)) }}</span>
            <span
              v-if="line.deduction != null && latestClose !== null"
              :class="showDeduction ? trendClass(latestClose - line.deduction) : 'invisible'"
              :title="`扣抵值：下一根 K 棒收盤高於 ${price(line.deduction)}，${line.label} 就會上升`"
            >
              扣 {{ price(line.deduction) }}
            </span>
          </span>
        </div>
      </div>
      <template v-for="(pane, index) in panes" :key="pane.key">
        <div
          v-if="boxes[index + 1] && bars.length > 0"
          class="pointer-events-none absolute left-1 z-[3] flex max-w-[calc(100%-4rem)] items-center gap-x-2 overflow-hidden rounded-sm bg-background/85 pr-1.5 pl-1 text-2xs whitespace-nowrap"
          :style="{ top: `${boxes[index + 1]!.top + 2}px` }"
        >
          <PaneMenu
            :panes="paneDefs"
            :index="index"
            @replace="savePanes(paneLayout.replace(paneDefs, index, $event))"
            @move="savePanes(paneLayout.move(paneDefs, index, $event))"
            @remove="savePanes(paneLayout.remove(paneDefs, index))"
          />
          <span v-for="line in pane.lines" :key="line.id" class="inline-flex items-center gap-1">
            <span
              v-if="line.kind !== 'histogram' && line.kind !== 'volume'"
              class="h-0.5 w-2.5 shrink-0 rounded-full"
              :style="{ background: `var(${line.color})` }"
              aria-hidden="true"
            />
            <span v-if="line.kind !== 'volume'" class="text-muted-foreground">{{
              line.label
            }}</span>
            <span :class="line.kind === 'histogram' ? trendClass(valueAt(line.values)) : undefined">
              {{ formatPaneValue(pane.resolved, valueAt(line.values)) }}
            </span>
          </span>
        </div>
      </template>
    </div>
  </section>
</template>
