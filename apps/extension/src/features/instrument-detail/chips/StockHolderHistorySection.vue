<script setup lang="ts">
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, ref, watch } from 'vue'

import type { HolderWeek } from '@tickside/core/domain/chips'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import { firstWeekWith, useMajorHolderHistory, type HolderMetric } from '@/queries/holder-history'
import LineSparkline from '@/ui/sparkline/LineSparkline.vue'

import { FOREIGN_HOLDING_HELP, HOLDERS_HELP } from '../chart-help'
import ChipsState from './ChipsState.vue'
import { datedIn, formatCount, formatRatio, shortDate, slashDate } from './chips-format'
import { CHIPS_GRID as grid, CHIPS_SUBHEADING } from './grid'
import HistoryFooter from './HistoryFooter.vue'
import PostCloseHeading from './PostCloseHeading.vue'

/**
 * Yahoo's weekly major holders (TDCC level 15) and the foreign and director holding ratios: a
 * trend row per figure over every week loaded, sharing one crosshair, then the weeks themselves.
 * Two years come with the sub-tab; each 「載入更早」 adds two more, back to 2019. A week Yahoo
 * skipped breaks the line and reads 「—」, never zero. An ETF has only the foreign ratio.
 */
const props = defineProps<{ instrumentId: InstrumentId }>()

const more = ref(0)
watch(
  () => props.instrumentId,
  () => {
    more.value = 0
    expanded.value = false
  },
)
const { history, refetchFailed } = useMajorHolderHistory(() => props.instrumentId, more)
const weeks = computed(() => history.value.weeks)

const METRICS: Record<
  HolderMetric,
  { row: string; column: string; format: (v: number | null) => string; name: string }
> = {
  majorRatio: {
    row: '千張大戶',
    column: '千張大戶',
    format: formatRatio,
    name: '千張大戶持股比例',
  },
  majorHolders: { row: '大戶人數', column: '人數', format: formatCount, name: '千張大戶人數' },
  foreignRatio: { row: '外資持股', column: '外資', format: formatRatio, name: '外資持股比例' },
  directorRatio: { row: '董監持股', column: '董監', format: formatRatio, name: '董監持股比例' },
}
/** Ratio first: it is the figure people read; then who holds it. */
const ORDER: HolderMetric[] = ['majorRatio', 'majorHolders', 'foreignRatio', 'directorRatio']
const metrics = computed(() => ORDER.filter((m) => history.value.metrics.includes(m)))
const hasMajor = computed(() => metrics.value.includes('majorRatio'))

const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const currentYear = computed(() => taipeiDate(now.value).slice(0, 4))
const dated = (iso: string) => datedIn(iso, currentYear.value)

// --- Trend rows ---------------------------------------------------------------------------------
const oldestFirst = computed(() => weeks.value.toReversed())
const series = (m: HolderMetric) => oldestFirst.value.map((w) => w[m])
/** The dashed level: the first week of the range that has the figure. */
const startLevel = (m: HolderMetric) => oldestFirst.value.find((w) => w[m] !== null)?.[m] ?? 0

/**
 * The least a trend row's height stands for: one percentage point for a ratio, 5% of the level
 * for a head count. A director ratio that moved 0.02 points then reads as flat, not as a cliff.
 */
const minSpan = (m: HolderMetric) => {
  if (m !== 'majorHolders') return 0.01
  const values = series(m).filter((v): v is number => v !== null)
  return values.length > 0 ? Math.max(...values) * 0.05 : 0
}

const hovered = ref<number | null>(null)
const pointed = computed<HolderWeek | null>(() =>
  hovered.value === null ? null : (oldestFirst.value[hovered.value] ?? null),
)
const shownWeek = computed(() => pointed.value ?? weeks.value[0] ?? null)

const range = computed(() => {
  const first = oldestFirst.value[0]
  const last = weeks.value[0]
  return first && last ? `${dated(first.date)}–${dated(last.date)}，${weeks.value.length} 週` : ''
})
const extremes = (m: HolderMetric) => {
  const values = series(m).filter((v): v is number => v !== null)
  if (values.length === 0) return ''
  const gaps = series(m).length - values.length
  return (
    `最低 ${METRICS[m].format(Math.min(...values))}，最高 ${METRICS[m].format(Math.max(...values))}` +
    (gaps > 0 ? `，${gaps} 週沒有資料` : '')
  )
}

// --- Weekly rows --------------------------------------------------------------------------------
const SHORT = 8
const expanded = ref(false)
const rows = computed(() => (expanded.value ? weeks.value : weeks.value.slice(0, SHORT)))
const yearOf = (iso: string) => iso.slice(0, 4)
const blank = (w: HolderWeek) => metrics.value.every((m) => w[m] === null)
/** Label cell spans the number columns an ETF has no figures for, so figures stay right-aligned. */
const labelSpan = computed(() => `span ${5 - metrics.value.length}`)

const startNotice = computed(() => {
  const major = firstWeekWith(weeks.value, 'majorRatio')
  const foreign = firstWeekWith(weeks.value, 'foreignRatio')
  const parts = [
    major && `千張大戶從 ${slashDate(major)}`,
    foreign && `外資持股從 ${slashDate(foreign)}`,
  ].filter(Boolean)
  return parts.length > 0 ? `已到 Yahoo 資料的起點：${parts.join('、')}起` : '已到 Yahoo 資料的起點'
})

const footer = computed(() => {
  const h = history.value
  const count = weeks.value.length
  const toggle = expanded.value
    ? `只看近 ${SHORT} 週`
    : count > SHORT
      ? `顯示已載入的 ${count} 週`
      : null
  if (h.loading > 0) return { toggle, state: 'loading' as const, status: '載入中…', label: '' }
  if (h.atStart) return { toggle, state: 'start' as const, status: startNotice.value, label: '' }
  return {
    toggle,
    state: 'load' as const,
    status: '',
    label: h.error ? '無法取得更早的資料 · 重試' : '載入更早兩年',
  }
})
const loadMore = () => {
  expanded.value = true
  if (history.value.error) refetchFailed()
  else more.value += 1
}
</script>

<template>
  <section aria-labelledby="chips-holder-history">
    <PostCloseHeading
      id="chips-holder-history"
      title="大戶與持股比例"
      :help="metrics.length > 0 && !hasMajor ? FOREIGN_HOLDING_HELP : HOLDERS_HELP"
      :note="weeks[0] ? { date: shortDate(weeks[0].date), note: null, late: false } : null"
      cadence="每週更新"
    />
    <template v-if="weeks.length > 0 && metrics.length > 0">
      <p v-if="!hasMajor" class="px-3 pb-1.5 text-xs text-muted-foreground">
        Yahoo 不提供 ETF 的千張大戶與董監歷史，這裡只有{{
          metrics.map((m) => METRICS[m].row).join('、')
        }}；各級距每週的變化見下方「完整分級歷史」。
      </p>

      <template v-if="weeks.length > 1">
        <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
          <span class="col-span-4 truncate">{{ range }}</span>
          <span class="text-right" :class="pointed && 'text-foreground'">
            {{ shownWeek ? shortDate(shownWeek.date) : '' }}
          </span>
        </div>
        <div v-for="m in metrics" :key="m" :class="grid" class="h-8 text-xs">
          <span class="text-muted-foreground">{{ METRICS[m].row }}</span>
          <div
            class="col-span-3 h-6"
            role="img"
            :aria-label="`${METRICS[m].name}走勢，${range}，${extremes(m)}，虛線是第一週的水準`"
          >
            <LineSparkline
              :values="series(m)"
              :reference="startLevel(m)"
              :min-span="minSpan(m)"
              :highlight="hovered"
              @hover="hovered = $event"
            />
          </div>
          <span
            v-if="shownWeek && shownWeek[m] === null"
            class="text-right text-2xs text-subtle-foreground"
            >沒有資料</span
          >
          <span v-else class="text-right">{{ METRICS[m].format(shownWeek?.[m] ?? null) }}</span>
        </div>
      </template>

      <h3 :class="CHIPS_SUBHEADING" class="mt-1">每週</h3>
      <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
        <span :style="{ gridColumn: labelSpan }">週</span>
        <span v-for="m in metrics" :key="m" class="text-right">{{ METRICS[m].column }}</span>
      </div>
      <template v-for="(week, i) in rows" :key="week.date">
        <div
          v-if="i > 0 && yearOf(week.date) !== yearOf(rows[i - 1]!.date)"
          class="flex h-6 items-end px-3 pb-0.5 text-2xs font-medium text-subtle-foreground"
        >
          {{ yearOf(week.date) }}
        </div>
        <div :class="grid" class="h-6 text-xs">
          <span class="text-muted-foreground" :style="{ gridColumn: labelSpan }">{{
            shortDate(week.date)
          }}</span>
          <span
            v-if="blank(week)"
            class="text-right text-2xs text-subtle-foreground"
            :style="{ gridColumn: `span ${metrics.length}` }"
            >沒有資料</span
          >
          <template v-else>
            <span
              v-for="m in metrics"
              :key="m"
              class="text-right"
              :class="week[m] === null && 'text-subtle-foreground'"
              >{{ METRICS[m].format(week[m]) }}</span
            >
          </template>
        </div>
      </template>
      <HistoryFooter
        :toggle="footer.toggle"
        :state="footer.state"
        :status="footer.status"
        :load-label="footer.label"
        @toggle="expanded = !expanded"
        @load="loadMore"
      />
      <p class="px-3 pt-2 text-2xs text-subtle-foreground">
        <template v-if="hasMajor">千張大戶是持股超過 1,000 張的股東占集保庫存的比例。</template>來自
        Yahoo 股市，週別標最後交易日；「—」與走勢的斷點是 Yahoo 缺那一週，不是
        0。各列刻度不同（比例至少 1
        個百分點，所以小變化畫得平），虛線是第一週的水準，指向走勢看當週數字。
      </p>
    </template>
    <ChipsState
      v-else
      :pending="history.loading > 0"
      :error="history.error"
      error-title="無法取得大戶與持股比例"
      empty="Yahoo 沒有這檔的大戶與持股比例資料"
      :rows="4"
      @retry="refetchFailed()"
    />
  </section>
</template>
