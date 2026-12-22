<script setup lang="ts">
import { useElementSize } from '@vueuse/core'
import { computed, ref, watch } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { usePeRiver } from '@/queries/company-history'
import { formatPriceOf } from '@/ui/format'
import Skeleton from '@/ui/loading/Skeleton.vue'

import { PE_RIVER_HELP } from '../chart-help'
import ChipsState from '../chips/ChipsState.vue'
import PostCloseHeading from '../chips/PostCloseHeading.vue'
import { formatDollars, monthLabel, riverGeometry, riverLabels } from './fundamentals-format'

/**
 * 基本〔評價〕's P/E river (本益比河流): five years of monthly average price against six multiples
 * of the trailing four quarters' EPS, as Yahoo computes them. The bands are valuation zones, not
 * moves, so never red or green: the overlay hues at low opacity, cool at the cheap end and warm at
 * the dear end (cyan, blue, magenta, orange, amber), so where the price runs reads at a glance. A
 * loss or a new listing has no bands: the section says why instead of drawing a bare price line.
 */
const props = defineProps<{
  instrumentId: InstrumentId
  /** Expanded, the chart is taller; the content is the same. */
  expanded: boolean
}>()

const query = usePeRiver(() => props.instrumentId)
const river = computed(() => query.data.value ?? null)

const chartHeight = computed(() => (props.expanded ? 200 : 128))
const WIDTH = 100
const geometry = computed(() =>
  river.value ? riverGeometry(river.value, WIDTH, chartHeight.value) : null,
)
// 14 px between labels: an 11 px line and a little air.
const labels = computed(() =>
  geometry.value && river.value ? riverLabels(geometry.value, river.value, 14) : [],
)
/**
 * Cheapest first, a monotonic walk round the hue wheel (200 → 250 → 320 → 50 → 75), and the
 * opacity rises with it so the bands also deepen toward the dear end: at one opacity the amber
 * band, the lightest hue, read lighter than the cheapest. Amber needs the biggest step; dark
 * needs more throughout, or the bands turn to mud. Checked by relative luminance: monotonic in
 * both themes (light 0.88 → 0.62, dark 0.027 → 0.098).
 */
const BAND_FILL = [
  'fill-series-4/10 dark:fill-series-4/18',
  'fill-series-2/15 dark:fill-series-2/24',
  'fill-series-3/20 dark:fill-series-3/30',
  'fill-series-5/25 dark:fill-series-5/36',
  'fill-series-1/45 dark:fill-series-1/42',
]

const hovered = ref<number | null>(null)
watch(
  () => props.instrumentId,
  () => (hovered.value = null),
)
const months = computed(() => river.value?.months ?? [])
/** The month the readout describes: the pointed one, else the latest with a price. */
const shownIndex = computed(() => {
  if (hovered.value !== null) return hovered.value
  const prices = river.value?.avgPrice ?? []
  return prices.findLastIndex((p) => p !== null)
})
const readout = computed(() => {
  const r = river.value
  const i = shownIndex.value
  if (!r || i < 0) return null
  const price = r.avgPrice[i] ?? null
  const eps = r.eps4q[i] ?? null
  return {
    month: monthLabel(r.months[i]!),
    price: formatPriceOf(props.instrumentId, price),
    eps: formatDollars(eps),
    pe: price !== null && eps !== null && eps > 0 ? (price / eps).toFixed(1) : null,
  }
})

const svg = ref<SVGSVGElement | null>(null)
const { width: svgWidth } = useElementSize(svg)
function onMove(event: PointerEvent) {
  const box = (event.currentTarget as SVGElement).getBoundingClientRect()
  const n = months.value.length
  if (box.width === 0 || n < 2) return
  const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width))
  hovered.value = Math.round(ratio * (n - 1))
}

/** January of each year along the bottom, the first one dropped when it would crowd the edge. */
const years = computed(() => {
  const n = months.value.length
  if (n < 2) return []
  const minGap = svgWidth.value > 0 ? 28 / svgWidth.value : 0.1
  return months.value
    .map((m, i) => ({ year: m.slice(0, 4), at: i / (n - 1), january: m.endsWith('-01') }))
    .filter((m) => m.january && m.at >= minGap / 2 && m.at <= 1 - minGap / 2)
})

const latestEps = computed(() => {
  const eps = river.value?.eps4q ?? []
  return eps.findLast((e) => e !== null) ?? null
})
const range = computed(() => {
  const m = months.value
  return m.length > 1 ? `${monthLabel(m[0]!)}–${monthLabel(m.at(-1)!)}` : ''
})
const summary = computed(() => {
  const r = readout.value
  if (!r) return ''
  const multiples = river.value?.multiples.join('、') ?? ''
  return (
    `本益比河流，${range.value}，倍數線 ${multiples} 倍。` +
    `${r.month} 月均價 ${r.price} 元` +
    (r.pe ? `，約 ${r.pe} 倍本益比` : '')
  )
})
</script>

<template>
  <section aria-labelledby="fund-river">
    <PostCloseHeading
      id="fund-river"
      title="本益比河流"
      :cadence="geometry ? range : undefined"
      :help="PE_RIVER_HELP"
    />
    <template v-if="geometry && readout">
      <div class="flex h-6 items-center gap-2 px-3 text-2xs whitespace-nowrap">
        <span :class="hovered === null ? 'text-subtle-foreground' : 'text-foreground'">{{
          readout.month
        }}</span>
        <span class="text-foreground">均價 {{ readout.price }}</span>
        <span class="truncate text-muted-foreground"
          >近四季 EPS {{ readout.eps
          }}<template v-if="readout.pe"> · {{ readout.pe }} 倍</template></span
        >
      </div>
      <div class="flex gap-1.5 px-3" :style="{ height: `${chartHeight}px` }">
        <svg
          ref="svg"
          :viewBox="`0 0 ${WIDTH} ${chartHeight}`"
          preserveAspectRatio="none"
          class="h-full min-w-0 flex-1 overflow-visible"
          role="img"
          :aria-label="summary"
          @pointermove="onMove"
          @pointerleave="hovered = null"
        >
          <polygon
            v-for="(points, b) in geometry.bands"
            :key="`band-${b}`"
            :points="points"
            :class="BAND_FILL[b] ?? BAND_FILL.at(-1)"
          />
          <template v-for="(line, l) in geometry.lines" :key="`line-${l}`">
            <polyline
              v-for="(points, s) in line"
              :key="s"
              :points="points"
              fill="none"
              class="stroke-border-strong"
              vector-effect="non-scaling-stroke"
            />
          </template>
          <polyline
            v-for="(points, s) in geometry.price"
            :key="`price-${s}`"
            :points="points"
            fill="none"
            class="stroke-foreground"
            stroke-width="1.5"
            stroke-linejoin="round"
            stroke-linecap="round"
            vector-effect="non-scaling-stroke"
          />
          <line
            v-if="hovered !== null"
            :x1="geometry.x(hovered)"
            y1="0"
            :x2="geometry.x(hovered)"
            :y2="chartHeight"
            class="stroke-chart-crosshair"
            vector-effect="non-scaling-stroke"
          />
        </svg>
        <div class="relative w-9 shrink-0 text-2xs text-subtle-foreground" aria-hidden="true">
          <span
            v-for="label in labels"
            :key="label.multiple"
            class="absolute left-0 -translate-y-1/2 leading-none whitespace-nowrap"
            :style="{ top: `${label.y}px` }"
            >{{ label.multiple }}倍</span
          >
        </div>
      </div>
      <div
        class="relative mr-[2.625rem] ml-3 h-4 text-2xs text-subtle-foreground"
        aria-hidden="true"
      >
        <span
          v-for="tick in years"
          :key="tick.year"
          class="absolute top-0.5 -translate-x-1/2 leading-none"
          :style="{ left: `${tick.at * 100}%` }"
          >{{ tick.year }}</span
        >
      </div>
      <p class="px-3 pt-1 pb-3 text-2xs text-subtle-foreground">
        每條線是近四季 EPS
        乘上一個本益比倍數；月均價落在哪兩條線之間，就是當時大約幾倍的本益比。本月的均價只算到今天。來自
        Yahoo 股市。
      </p>
    </template>
    <div v-else-if="query.isPending.value" class="px-3 pb-3" aria-label="載入中">
      <Skeleton class="mt-1.5 h-3 w-48" />
      <Skeleton class="mt-2" :style="{ height: `${chartHeight}px` }" />
    </div>
    <p v-else-if="river && !query.error.value" class="px-3 pb-3 text-xs text-muted-foreground">
      <template v-if="latestEps !== null && latestEps <= 0"
        >近四季 EPS {{ formatDollars(latestEps) }} 元，不是正數，畫不出本益比河流。</template
      >
      <template v-else
        >近四季 EPS 還不齊（剛上市或資料不足），Yahoo 沒有這檔的本益比河流。</template
      >
    </p>
    <ChipsState
      v-else
      :pending="false"
      :error="query.error.value"
      error-title="無法取得本益比河流"
      empty="Yahoo 沒有這檔的本益比河流"
      @retry="query.refetch()"
    />
  </section>
</template>
