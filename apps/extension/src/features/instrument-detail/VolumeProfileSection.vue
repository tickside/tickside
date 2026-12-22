<script setup lang="ts">
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'

import { summarizeVolumeProfile } from '@tickside/core/compute/trade-detail'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import type { VolumeProfilePeriod } from '@tickside/core/domain/trade-detail'
import { useVolumeProfile } from '@/queries/trade-detail'
import { cn } from '@/ui/cn'
import { formatPriceOf } from '@/ui/format'
import HelpTip from '@/ui/help/HelpTip.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import { VOLUME_PROFILE_HELP } from './chart-help'
import ChipsState from './chips/ChipsState.vue'
import { formatCount } from './chips/chips-format'
import { CHIPS_SEGMENT } from './chips/grid'
import {
  aroundNote,
  isoDay,
  ladderLine,
  profileRows,
  quoteOfDay,
  type LadderLine,
  type PriceContext,
} from './trade-detail-format'

/**
 * 分價 (lower zone): lots traded at each price today, or over ten price ranges in the last quarter
 * (Yahoo, data-sources §15), as a ladder from the highest price down with the last trade's bin
 * marked. There is no inside/outside split. Polled only while the market trades.
 */
const props = defineProps<{
  instrumentId: InstrumentId
  quote?: PriceContext
  expanded: boolean
}>()

const period = ref<VolumeProfilePeriod>('day')
const query = useVolumeProfile(
  () => props.instrumentId,
  () => period.value,
)
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })

const profile = computed(() => query.data.value ?? null)
const rows = computed(() =>
  profile.value ? profileRows(profile.value, props.instrumentId, props.quote) : [],
)
const summary = computed(() =>
  profile.value ? summarizeVolumeProfile(profile.value, props.quote?.price) : null,
)

/** The heading's note: the day (when not today) or the quarter's end, and the total in 張. */
const note = computed(() => {
  const p = profile.value
  if (!p || !summary.value) return null
  const total = `合計 ${formatCount(summary.value.total)} 張`
  if (p.period === 'quarter') {
    return {
      label: `至 ${isoDay(p.date)} · ${total}`,
      hint: `近一季（約三個月）到 ${isoDay(p.date)} 的成交，分成 10 個價格區間；盤中含今天的成交。量的單位是張`,
    }
  }
  const today = p.date === taipeiDate(now.value)
  return {
    label: today ? total : `${isoDay(p.date)} · ${total}`,
    hint: today
      ? '今天每個成交價的累計量，盤中每 10 秒更新，比報價的總量晚幾秒。量的單位是張'
      : `${isoDay(p.date)} 每個成交價的累計量（最近一個交易日）；今天開盤後換成今天的。量的單位是張`,
  }
})

const levels = computed(() => {
  const p = profile.value
  if (!p || p.period !== 'quarter' || (p.support === null && p.resistance === null)) return null
  const id = props.instrumentId
  return `Yahoo 估的支撐 ${formatPriceOf(id, p.support)} · 壓力 ${formatPriceOf(id, p.resistance)}`
})

const around = computed(() => (summary.value ? aroundNote(summary.value) : null))

/**
 * Dashed hairlines across the bars: the day's reference price (the line between up and down), or
 * Yahoo's support and resistance over the quarter. Through the row that holds the price, else on
 * the edge between the rows around it; a price beyond every row gets a row of its own past that
 * end, with its price and name (on a down day the reference is above every trade).
 */
const lines = computed(() => {
  const p = profile.value
  if (!p) return []
  const price = (value: number) => formatPriceOf(props.instrumentId, value)
  const reference = p.period === 'day' ? quoteOfDay(p.date, props.quote)?.prevClose : null
  const marks =
    p.period === 'day'
      ? reference == null
        ? []
        : [{ price: reference, name: '參考價', label: `參考價 ${price(reference)}` }]
      : [
          ...(p.resistance === null
            ? []
            : [
                {
                  price: p.resistance,
                  name: '壓力',
                  label: `Yahoo 估的壓力 ${price(p.resistance)}`,
                },
              ]),
          ...(p.support === null
            ? []
            : [{ price: p.support, name: '支撐', label: `Yahoo 估的支撐 ${price(p.support)}` }]),
        ]
  const span = p.period === 'day' ? '今天所有成交價' : '近一季所有區間'
  return marks.flatMap(
    (mark): (LadderLine & { name: string; label: string; text: string; hint: string })[] => {
      const at = ladderLine(p.bins, mark.price)
      if (!at) return []
      const side = at.beyond === 'above' ? '高於' : '低於'
      return [
        {
          ...at,
          name: mark.name,
          label: mark.label,
          text: price(mark.price),
          hint: at.beyond ? `虛線：${mark.label}，${side}${span}` : `虛線：${mark.label}`,
        },
      ]
    },
  )
})
const linesAt = (row: number) => lines.value.filter((line) => !line.beyond && line.row === row)
const beyond = (side: 'above' | 'below') => lines.value.filter((line) => line.beyond === side)
const LINE_AT = { top: 'top-0', middle: 'top-1/2', bottom: 'bottom-0' } as const

// Opens on the last trade's bin: with 38 prices (0050) it can sit below a half zone's fold. Once per
// instrument and period, so the 10-second refresh never moves the list under the reader.
const list = useTemplateRef<HTMLElement>('list')
/** The period row's height, sticky over the top of the ladder. */
const STICKY = 32
let centred = ''
watch(
  rows,
  async () => {
    const key = `${props.instrumentId}:${period.value}`
    if (centred === key || !rows.value.some((row) => row.current)) return
    centred = key
    await nextTick()
    const ladder = list.value
    const row = ladder?.querySelector<HTMLElement>('[data-current]')
    const scroller = ladder?.closest<HTMLElement>('.scroll-y')
    if (!ladder || !row || !scroller) return
    const offset = row.getBoundingClientRect().top - scroller.getBoundingClientRect().top
    // The sticky period row covers the top 32 px.
    if (offset < STICKY || offset + row.offsetHeight > scroller.clientHeight) {
      const target = scroller.scrollTop + offset - scroller.clientHeight / 2 + row.offsetHeight / 2
      const max = scroller.scrollHeight - scroller.clientHeight
      // Land on a row boundary under the sticky row, so no half-hidden row peeks out below it,
      // and round down from the end of the zone, where the browser would clamp it off the grid.
      const listTop =
        ladder.getBoundingClientRect().top -
        scroller.getBoundingClientRect().top +
        scroller.scrollTop
      const step = row.offsetHeight
      const grid = (top: number, round: (n: number) => number) =>
        listTop - STICKY + round((top - listTop + STICKY) / step) * step
      scroller.scrollTop = Math.max(0, Math.min(grid(target, Math.round), grid(max, Math.floor)))
    }
  },
  { flush: 'post' },
)

const PERIODS = [
  { id: 'day', label: '當日' },
  { id: 'quarter', label: '近一季' },
] as const
const heading = 'flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground'
const grid = computed(() =>
  cn(
    'grid items-center gap-x-2 px-3 whitespace-nowrap',
    profile.value?.period === 'quarter'
      ? 'grid-cols-[6rem_minmax(0,1fr)_minmax(0,4rem)_2.75rem]'
      : 'grid-cols-[4rem_minmax(0,1fr)_minmax(0,4rem)_2.75rem]',
  ),
)
</script>

<template>
  <section aria-labelledby="detail-profile" :class="expanded && 'border-t'">
    <!-- The tab names it in a half zone; expanded, the chart above needs a heading between. -->
    <h2 id="detail-profile" :class="expanded ? heading : 'sr-only'">分價</h2>
    <!-- Stays in view while the ladder scrolls (0050 trades at 30-odd prices a day). -->
    <div class="sticky top-0 z-10 flex h-8 items-center justify-between gap-2 bg-background px-3">
      <div class="flex shrink-0 gap-1" role="group" aria-label="分價的期間">
        <button
          v-for="p in PERIODS"
          :key="p.id"
          type="button"
          :class="CHIPS_SEGMENT"
          :aria-pressed="period === p.id"
          @click="period = p.id"
        >
          {{ p.label }}
        </button>
        <HelpTip :help="VOLUME_PROFILE_HELP" />
      </div>
      <Tooltip v-if="note" :text="note.hint">
        <span class="truncate text-2xs text-subtle-foreground">
          {{ note.label }}
        </span>
      </Tooltip>
    </div>

    <template v-if="profile && rows.length > 0">
      <ul ref="list" class="text-xs" :aria-label="note?.hint">
        <Tooltip v-for="line in beyond('above')" :key="`beyond-${line.name}`" :text="line.hint">
          <li :class="cn(grid, 'h-5')">
            <span class="text-right text-muted-foreground">{{ line.text }}</span>
            <span class="relative self-stretch" aria-hidden="true">
              <span
                class="absolute inset-x-0 top-1/2 border-t border-dashed border-muted-foreground"
              />
            </span>
            <span />
            <span class="text-right text-2xs text-subtle-foreground">{{ line.name }}</span>
          </li>
        </Tooltip>
        <Tooltip
          v-for="(row, index) in rows"
          :key="row.key"
          :text="[row.hint, ...linesAt(index).map((line) => line.hint)].join('\n')"
        >
          <li
            :class="cn(grid, 'h-5', row.current && 'bg-accent')"
            :data-current="row.current || undefined"
          >
            <span class="text-right" :class="row.current && 'font-medium'">
              <span
                :class="
                  cn(
                    row.tone,
                    row.limit === 'up' &&
                      '-mr-1 rounded-sm bg-limit-up px-1 text-limit-up-foreground',
                    row.limit === 'down' &&
                      '-mr-1 rounded-sm bg-limit-down px-1 text-limit-down-foreground',
                  )
                "
                >{{ row.label }}</span
              >
              <span v-if="row.current" class="sr-only">（現價）</span>
            </span>
            <span class="relative flex items-center self-stretch">
              <span class="h-3 rounded-xs" :class="row.bar" :style="{ width: row.width }" />
              <!-- Over the bar: the quarter's bars are border-strong, and the heaviest fills the row. -->
              <span
                v-for="line in linesAt(index)"
                :key="line.label"
                class="absolute inset-x-0 border-t border-dashed border-muted-foreground"
                :class="LINE_AT[line.at]"
                aria-hidden="true"
              />
            </span>
            <span class="text-right">{{ row.volume }}</span>
            <span class="text-right text-2xs text-subtle-foreground">{{ row.share }}</span>
          </li>
        </Tooltip>
        <Tooltip v-for="line in beyond('below')" :key="`beyond-${line.name}`" :text="line.hint">
          <li :class="cn(grid, 'h-5')">
            <span class="text-right text-muted-foreground">{{ line.text }}</span>
            <span class="relative self-stretch" aria-hidden="true">
              <span
                class="absolute inset-x-0 top-1/2 border-t border-dashed border-muted-foreground"
              />
            </span>
            <span />
            <span class="text-right text-2xs text-subtle-foreground">{{ line.name }}</span>
          </li>
        </Tooltip>
      </ul>
      <div class="space-y-1 px-3 pt-2 pb-3 text-2xs text-subtle-foreground">
        <p v-if="around">{{ around }}</p>
        <p v-if="levels">{{ levels }}{{ lines.length > 0 ? '（虛線）' : '' }}</p>
        <p>
          {{
            profile.period === 'day'
              ? `每個成交價今天累計的量；底色那一列是現價${lines.length > 0 ? `，虛線是${lines[0]!.label}` : ''}。沒有內外盤的拆分。`
              : '近一季的量分在 10 個價格區間；底色那一列含現價。'
          }}
        </p>
      </div>
    </template>

    <ChipsState
      v-else
      :pending="query.isPending.value"
      :error="query.error.value"
      error-title="無法取得分價"
      :empty="period === 'day' ? '今天還沒有成交' : 'Yahoo 沒有這檔近一季的分價'"
      :rows="5"
      @retry="query.refetch()"
    />
  </section>
</template>
