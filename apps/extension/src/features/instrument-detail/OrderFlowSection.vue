<script setup lang="ts">
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed } from 'vue'

import { bidAskRatio } from '@tickside/core/compute/quote-metrics'
import type { OrderFlow } from '@tickside/core/domain/fundamentals'
import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import {
  crossesMidnight,
  latestFuturesSession,
  marketOf,
  MARKETS,
  preOpenSession,
  zonedClock,
} from '@tickside/core/domain/market'
import { useMarketCalendars } from '@/queries/calendars'
import { useMarketPhases } from '@/queries/market-phase'
import { formatCompact } from '@/ui/format'
import HelpTip from '@/ui/help/HelpTip.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import { ORDER_FLOW_HELP } from './chart-help'

/**
 * 委買委賣: cumulative orders of a whole market (an index, in lots) or of one futures contract
 * (contracts, counted per session). Laid out as 內外盤 just above it on the page: the selling
 * side (委賣, down colour) on the left, the buying side (委買, up colour) on the right, so the two
 * bars read the same way.
 */
const props = defineProps<{
  instrumentId: InstrumentId
  flow: OrderFlow
  /** When the figures were last updated (the quote's time), for the date once trading ends. */
  asOf?: number
}>()

const phaseOf = useMarketPhases()
const calendars = useMarketCalendars()
// Which session the totals belong to changes on the clock, not only on a refresh.
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const futures = computed(() => venueOf(props.instrumentId) === 'fut')
const unit = computed(() => marketOf(props.instrumentId).volumeUnit)

const dateFormat = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  month: 'numeric',
  day: 'numeric',
})

/**
 * The date a futures session opened on, from the last update: a night session's early-morning
 * trades belong to the evening before (12/8 夜盤 runs into 12/9 05:00).
 */
function sessionDate(at: number, night: boolean): string {
  const { minutes } = zonedClock(new Date(at), MARKETS.fut.timeZone)
  const nightClose = MARKETS.fut.sessions.find(crossesMidnight)!.close
  return dateFormat.format(night && minutes < nightClose ? at - 86_400_000 : at)
}

/** What the totals cover: the session in progress, or the one that ended (with its date). */
const scope = computed(() => {
  const phase = phaseOf.value(props.instrumentId)
  if (futures.value) {
    const holidays = calendars.value.fut
    // Yahoo restarts the totals before a session opens (data-sources §8.1), and polling resumes
    // inside that window, so the figures may already be the coming session's.
    const coming = preOpenSession(MARKETS.fut, now.value, holidays)
    if (coming) {
      return {
        label: `${coming.name}開盤前`,
        hint: `${coming.name}開盤前 Yahoo 就把累計委託重新起算，這時的數字可能已經屬於即將開盤的${coming.name}，不是上一個時段的全場；單位 ${unit.value}`,
      }
    }
    const session = latestFuturesSession(now.value, holidays)
    const name = session.name
    if (phase.trading) {
      return {
        label: `${name}累計`,
        hint: `這個合約${name}到目前的累計委託，日盤、夜盤各自從 0 算；單位 ${unit.value}`,
      }
    }
    const day = props.asOf ? sessionDate(props.asOf, crossesMidnight(session)) : null
    return {
      label: day ? `${day} ${name}全場` : `${name}全場`,
      hint: `這個合約${day ? ` ${day} ` : '上一個'}${name}整場的累計委託，日盤、夜盤各自從 0 算；單位 ${unit.value}`,
    }
  }
  const market = marketOf(props.instrumentId).label
  const day = props.asOf ? dateFormat.format(props.asOf) : null
  return {
    label: phase.trading ? '今日累計' : day ? `${day} 全日` : '全日',
    hint: `${market}整個市場${phase.trading ? '今天到目前' : '當天'}的累計委託；單位 ${unit.value}`,
  }
})

/** 委賣's share of the two, as the left part of the bar. */
const askShare = computed(() => {
  const total = props.flow.bidVolume + props.flow.askVolume
  return total > 0 ? props.flow.askVolume / total : null
})
const ratio = computed(() => bidAskRatio(props.flow))

const stats = computed(() => {
  const f = props.flow
  const rows: { label: string; value: string; hint?: string }[] = [
    { label: '委賣筆數', value: `${formatCompact(f.askOrders)} 筆` },
    { label: '委買筆數', value: `${formatCompact(f.bidOrders)} 筆` },
    {
      label: '委買/委賣',
      value: ratio.value === null ? '—' : ratio.value.toFixed(2),
      hint: `委買${unit.value}數 ÷ 委賣${unit.value}數；大於 1 表示掛著要買的量比要賣的多`,
    },
  ]
  // An index's traded volume shows in 報價 (QuoteStats); Yahoo leaves a future's trade count empty.
  if (!futures.value && f.trades !== null) {
    rows.push({ label: '成交筆數', value: `${formatCompact(f.trades)} 筆` })
  }
  return rows
})
const percent = (value: number) => `${(value * 100).toFixed(1)}%`
</script>

<template>
  <section aria-labelledby="detail-order-flow" class="border-t">
    <h2
      class="flex h-8 items-center justify-between gap-2 px-3 text-2xs font-medium text-muted-foreground"
    >
      <span class="flex shrink-0 items-center gap-0.5">
        <span id="detail-order-flow">委買委賣</span>
        <HelpTip :help="ORDER_FLOW_HELP" />
      </span>
      <Tooltip :text="scope.hint">
        <span class="truncate font-normal text-subtle-foreground">{{ scope.label }}</span>
      </Tooltip>
    </h2>
    <div class="@container px-3 pb-3">
      <!-- Same anatomy and sides as 內外盤 in the 報價 section: sellers left, buyers right. -->
      <div class="flex justify-between gap-2 text-2xs">
        <span class="text-down">
          委賣 {{ formatCompact(flow.askVolume) }} {{ unit
          }}<template v-if="askShare !== null"> · {{ percent(askShare) }}</template>
        </span>
        <span class="text-up">
          <template v-if="askShare !== null">{{ percent(1 - askShare) }} · </template
          >{{ formatCompact(flow.bidVolume) }} {{ unit }} 委買
        </span>
      </div>
      <div
        v-if="askShare !== null"
        class="mt-1 flex h-1 gap-px overflow-hidden rounded-sm"
        role="img"
        :aria-label="`委賣占 ${percent(askShare)}，委買占 ${percent(1 - askShare)}`"
      >
        <div class="bg-down" :style="{ width: percent(askShare) }" />
        <div class="flex-1 bg-up" />
      </div>
      <dl
        class="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs @[30rem]:grid-cols-4 @[30rem]:gap-x-4"
      >
        <Tooltip v-for="stat in stats" :key="stat.label" :text="stat.hint">
          <div class="flex justify-between gap-2">
            <dt class="text-muted-foreground">{{ stat.label }}</dt>
            <dd>{{ stat.value }}</dd>
          </div>
        </Tooltip>
      </dl>
    </div>
  </section>
</template>
