<script setup lang="ts">
import { Maximize, Minimize, TriangleAlert } from '@lucide/vue'
import type { UTCTimestamp } from 'lightweight-charts'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'

import { rescaleCandles } from '@tickside/core/compute/price-scale'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf } from '@tickside/core/domain/market'
import { listingVenueOf } from '@tickside/core/domain/market-day'
import type { Quote } from '@tickside/core/domain/quote'
import { askForLikeness } from '@/features/screen/look-like'
import { useCandles } from '@/queries/candles'
import { usePriceScale } from '@/queries/price-scale'
import { useSettings } from '@/stores/settings'
import { useUi } from '@/stores/ui'
import CandleChart, { type ChartPane, type PaneBox } from '@/ui/chart/CandleChart.vue'
import type { ChartDrawing } from '@/ui/chart/drawing'
import { marketTimeFormat } from '@/ui/chart/time'
import { cn } from '@/ui/cn'
import { formatPriceOf, priceFormatterOf, trendClass } from '@/ui/format'
import Spinner from '@/ui/loading/Spinner.vue'
import { describeFailure } from '@/queries/errors'
import ErrorState from '@/ui/loading/ErrorState.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import IndicatorMenu from './IndicatorMenu.vue'
import {
  DEFAULT_MAIN_WEIGHT,
  paneLayout,
  resolveOverlays,
  resolvePanes,
  type LegendLine,
  type ResolvedPane,
} from './indicators'
import { detailKindOf } from './layout'
import PaneMenu from './PaneMenu.vue'
import { adjustingText, drawnPattern, screenPeriodOf } from './pattern-row'
import PatternRow from './PatternRow.vue'
import { PERIODS, periodOf } from './periods'
import { usePatterns, type ShownPattern } from './use-patterns'

/**
 * Candles with overlays and a stack of indicator panes that the user adds, reorders, swaps and
 * resizes (dragging a divider); the layout is synced in settings. Legends sit over each pane.
 * The panel fills the height it is given.
 *
 * In a half zone of the detail page it is a preview (ADR 0017): the candles and the volume pane
 * only, without pane menus; the user's other panes appear once the zone is expanded.
 *
 * The chart patterns it is in are a line of the main legend, and one of them is drawn.
 */
const props = defineProps<{
  instrumentId: InstrumentId
  /** Name and price, shown over the chart in full screen (the header is hidden then). */
  summary?: { name: string; price: string; change: string; tone: string }
  preview?: boolean
  quote?: Quote
  /** The pattern to draw where these bars have it: come for from 選股, or picked here. */
  pattern?: string
}>()
const emit = defineEmits<{
  /** None: whichever is first. */
  pickPattern: [id?: string]
  /** 選股 has been asked for stocks like this one. */
  screen: []
}>()
/** Full screen (formerly 最大化): the detail page hides its header and tab rows. */
const fullscreen = defineModel<boolean>('fullscreen', { default: false })

const ui = useUi()
const period = computed(() => periodOf(ui.state.value.chartPeriod))
const minuteBars = computed(() => period.value.endsWith('m') && period.value !== 'm')

const candles = useCandles(() => [props.instrumentId], period)
// While another period loads, placeholder data belongs to the previous period: show nothing.
const traded = computed(() =>
  candles.isPlaceholderData.value ? [] : (candles.data.value?.[props.instrumentId] ?? []),
)
const market = computed(() => marketOf(props.instrumentId))

/** 還原: everything on the chart is on today's price scale (ADR 0033). */
const canAdjust = computed(() => listingVenueOf(props.instrumentId) !== null)
const adjusting = computed(() => canAdjust.value && !ui.state.value.chartAsTraded)
const scale = usePriceScale(
  () => props.instrumentId,
  {
    period,
    bars: traded,
  },
  // As traded the patterns go by it all the same; there are none in months.
  () => adjusting.value || period.value !== 'm',
)
const rescaled = computed(() =>
  adjusting.value && scale.data.value
    ? rescaleCandles(traded.value, period.value, market.value.timeZone, scale.data.value)
    : null,
)
const bars = computed(() => (adjusting.value ? (rescaled.value?.candles ?? []) : traded.value))
/** The bars are in, but not yet what to put them on one scale by. */
const awaitingScale = computed(
  () => adjusting.value && traded.value.length > 0 && scale.data.value === undefined,
)
const priceFormatter = computed(() => priceFormatterOf(props.instrumentId))
const price = (value: number | null | undefined) => formatPriceOf(props.instrumentId, value)

// Only the indicators that are switched on are computed.
const settings = useSettings()
const overlayDefs = computed(() => resolveOverlays(settings.settings.value?.chartOverlays ?? null))
const paneDefs = computed(() => resolvePanes(settings.settings.value?.chartPanes ?? null))
const mainWeight = computed(() => settings.settings.value?.chartMainWeight ?? DEFAULT_MAIN_WEIGHT)
const overlays = computed(() => overlayDefs.value.flatMap((def) => def.compute(bars.value)))
// The preview keeps the volume pane only, if the user has one.
const shownPaneDefs = computed(() =>
  props.preview ? paneDefs.value.filter(({ def }) => def.id === 'volume') : paneDefs.value,
)
const panes = computed(() =>
  shownPaneDefs.value.map(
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
  // The preview shows a subset of the panes: its proportions are not the user's layout.
  if (props.preview) return
  const [main, ...rest] = weights
  if (main) settings.set('chartMainWeight', main)
  savePanes(paneLayout.reweigh(paneDefs.value, rest))
}

// ── Chart patterns ─────────────────────────────────────────────────────────────────────────

const own = usePatterns(
  () => props.instrumentId,
  period,
  traded,
  () => props.quote,
  candles.dataUpdatedAt,
  scale.data,
  () => rescaled.value?.factors ?? null,
)
const drawnNow = computed(() =>
  drawnPattern(own.patterns.value, props.pattern, ui.state.value.patternLinesHidden),
)
/** The same object while the lines are: the words beside them change with every quote. */
const drawing = computed<ChartDrawing | null>((before) => {
  const shown = drawnNow.value
  if (!shown) return null
  return before && before.lines === shown.lines && before.level === shown.level
    ? before
    : { lines: shown.lines, level: shown.level }
})
const patternRow = computed(
  () =>
    own.supported.value &&
    ((own.patterns.value?.length ?? 0) > 0 ||
      own.waiting.value ||
      own.failed.value ||
      (own.patterns.value !== null && scale.state.value !== 'all')),
)
// Brought into view when the chart opens with one and when one is picked. Not when data comes in
// later: the user may have zoomed since.
const reveal = ref(0)
let reveals = 0
const opened = computed(() => (own.patterns.value ? `${props.instrumentId}:${period.value}` : ''))
watch(
  opened,
  (known) => {
    reveal.value = known && drawnNow.value ? ++reveals : 0
  },
  { immediate: true },
)
function togglePattern(id: string) {
  const off = drawnNow.value?.id === id
  ui.set('patternLinesHidden', off)
  emit('pickPattern', off ? undefined : id)
  if (!off) reveal.value = ++reveals
}

const canFindAlike = computed(
  () => detailKindOf(props.instrumentId) === 'stock' && screenPeriodOf(period.value) !== null,
)
function findAlike({ length }: ShownPattern) {
  const [bar, chart] = [screenPeriodOf(period.value), own.chart.value]
  if (!bar || !chart) return
  askForLikeness(ui, { id: props.instrumentId, period: bar, length, chart })
  emit('screen')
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
    const key = `${Math.round(entry?.contentRect.width ?? 0)}|${fullscreen.value}|${props.preview}|${patternRow.value}|${overlays.value.map((l) => l.id).join()}`
    legendHeight.value = key === reservedFor ? Math.max(legendHeight.value, height) : height
    reservedFor = key
  })
  if (mainLegend.value) observer.observe(mainLegend.value)
})
onBeforeUnmount(() => observer?.disconnect())

const tab = (active: boolean) =>
  cn(
    'h-6 rounded-md px-1.25 text-xs whitespace-nowrap transition-colors @[23rem]/bar:px-2',
    active
      ? 'bg-accent font-medium text-foreground'
      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
  )
</script>

<template>
  <section class="flex min-h-0 flex-1 flex-col" aria-label="技術線圖">
    <!-- Down to 320 px, with the warning in it too, all of it has to stay on one line: below 23rem
         the buttons are narrower and their padding runs into the gutter. -->
    <div class="@container/bar flex h-8 shrink-0 items-center gap-0.5 px-3">
      <nav
        class="-ml-1.25 flex items-center @[23rem]/bar:ml-0 @[23rem]/bar:gap-0.5"
        aria-label="週期"
      >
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
      </nav>
      <div class="flex-1" />
      <Tooltip v-if="canAdjust" :text="adjustingText(adjusting, scale.state.value)">
        <button
          type="button"
          :aria-pressed="adjusting"
          :class="
            cn(
              tab(adjusting),
              'flex shrink-0 items-center gap-0.5',
              adjusting && 'hover:bg-accent-hover',
            )
          "
          @click="ui.set('chartAsTraded', adjusting)"
        >
          <TriangleAlert
            v-if="adjusting && scale.state.value !== 'all'"
            class="size-3 text-warning"
            aria-hidden="true"
          />還原
        </button>
      </Tooltip>
      <IndicatorMenu />
      <Tooltip :text="fullscreen ? '離開全螢幕（Esc）' : '全螢幕（收起標題列與分頁列）'">
        <button
          type="button"
          :aria-pressed="fullscreen"
          :aria-label="fullscreen ? '離開全螢幕' : '全螢幕'"
          class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground @max-[23rem]/bar:-mr-1"
          @click="fullscreen = !fullscreen"
        >
          <Minimize v-if="fullscreen" class="size-3.5" />
          <Maximize v-else class="size-3.5" />
        </button>
      </Tooltip>
    </div>

    <div class="relative flex-1 border-t" :class="preview ? 'min-h-0' : 'min-h-72'">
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
        :drawing="drawing"
        :reveal="reveal"
        @hover="hovered = $event"
        @layout="boxes = $event"
        @resize="onResize"
      />
      <Spinner v-else-if="candles.isFetching.value || awaitingScale" class="absolute inset-0" />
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
        <div v-if="fullscreen && summary" class="flex items-baseline gap-2 pb-0.5 text-xs">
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
        <PatternRow
          v-if="patternRow"
          :patterns="own.patterns.value"
          :drawn="drawnNow?.id ?? null"
          :last-text="own.lastText.value"
          :adjustments="scale.state.value"
          :marked="adjusting"
          :waiting="own.waiting.value"
          :failed="own.failed.value"
          :can-find-alike="canFindAlike"
          @toggle="togglePattern"
          @alike="findAlike"
          @retry="own.retry"
        />
        <!-- The preview keeps the chart's height for the candles: no overlay legend line. -->
        <div v-if="!preview" class="flex flex-wrap gap-x-3 whitespace-nowrap">
          <!-- Series colour on a line swatch, text in neutrals: series colours as 11 px text fall
               to 2.7:1 in the light theme (design review F12). -->
          <span v-for="line in overlays" :key="line.id" class="inline-flex items-center gap-1">
            <span
              class="h-0.5 w-2.5 shrink-0 rounded-full"
              :class="drawing && 'opacity-45'"
              :style="{ background: `var(${line.color})` }"
              aria-hidden="true"
            />
            <span class="text-muted-foreground">{{ line.label }}</span>
            <span>{{ price(valueAt(line.values)) }}</span>
            <Tooltip
              v-if="line.deduction != null && latestClose !== null"
              :text="`扣抵值：下一根 K 棒收盤高於 ${price(line.deduction)}，${line.label} 就會上升`"
            >
              <span :class="showDeduction ? trendClass(latestClose - line.deduction) : 'invisible'">
                扣 {{ price(line.deduction) }}
              </span>
            </Tooltip>
          </span>
        </div>
      </div>
      <template v-for="(pane, index) in panes" :key="pane.key">
        <div
          v-if="boxes[index + 1] && bars.length > 0"
          class="pointer-events-none absolute left-1 z-[3] flex max-w-[calc(100%-4rem)] items-center gap-x-2 overflow-hidden rounded-sm bg-background/85 pr-1.5 pl-1 text-2xs whitespace-nowrap"
          :style="{ top: `${boxes[index + 1]!.top + 2}px` }"
        >
          <span v-if="preview" class="font-medium text-muted-foreground">{{
            pane.resolved.def.label
          }}</span>
          <PaneMenu
            v-else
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
