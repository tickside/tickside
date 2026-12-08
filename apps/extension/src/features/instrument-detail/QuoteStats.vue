<script setup lang="ts">
import { computed } from 'vue'

import { amplitude } from '@tickside/core/compute/quote-metrics'
import type { QuoteExtras } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf } from '@tickside/core/domain/market'
import type { Quote } from '@tickside/core/domain/quote'
import type { IntradayFigures } from '@tickside/core/compute/quote-metrics'
import { formatCompact, formatMagnitude, formatPriceOf, trendClass } from '@/ui/format'

const props = defineProps<{
  instrumentId: InstrumentId
  quote: Quote
  extras?: QuoteExtras | null
  /** 昨量 and 今/昨量 (core `compute/quote-metrics.ts`). */
  figures?: IntradayFigures | null
  /** Taiwan stocks and indices, from daily history (core `week52Range` in `compute/technical.ts`). */
  week52?: { high: number; low: number } | null
}>()

const price = (value: number | null) => formatPriceOf(props.instrumentId, value)
const unit = computed(() => marketOf(props.instrumentId).volumeUnit)

const stats = computed(() => {
  const q = props.quote
  const x = props.extras
  const move = (value: number | null) => (value === null ? null : value - q.prevClose)
  const f = props.figures
  const rows: { label: string; value: string; tone?: string; hint?: string }[] = [
    { label: '開盤', value: price(q.open), tone: trendClass(move(q.open)) },
    { label: '最高', value: price(q.high), tone: trendClass(move(q.high)) },
    { label: '最低', value: price(q.low), tone: trendClass(move(q.low)) },
    { label: '昨收', value: price(q.prevClose) },
  ]
  if (x?.avgPrice != null) {
    rows.push({ label: '均價', value: price(x.avgPrice), tone: trendClass(move(x.avgPrice)) })
  }
  // MIS quotes an index without volume; the market's order statistics carry it.
  const volume = q.volume ?? x?.orderFlow?.tradedVolume ?? null
  if (volume !== null)
    rows.push({ label: '成交量', value: `${formatCompact(volume)} ${unit.value}` })
  if (f?.prevVolume != null) {
    // Futures: the night belongs to the next trading day, so after the day session the
    // "previous day" is the day session that just ended.
    rows.push(
      f.futuresNight
        ? {
            label: '日盤量',
            value: `${formatCompact(f.prevVolume)} ${unit.value}`,
            hint: '最近一個日盤的成交量。夜盤屬於下一個交易日，上方的成交量只算夜盤',
          }
        : {
            label: '昨量',
            value: `${formatCompact(f.prevVolume)} ${unit.value}`,
            hint: '前一個交易日的成交量',
          },
    )
  }
  if (f?.volumeRatio != null) {
    rows.push({
      label: '今/昨量',
      value: `${Math.round(f.volumeRatio * 100)}%`,
      hint: '今天的成交量是昨量的幾 %。沒有依時間校正：盤中會一路上升，收盤後才是全天的比較',
    })
  }
  if (x?.turnover != null) rows.push({ label: '成交值', value: `${formatCompact(x.turnover)}元` })
  rows.push({ label: '振幅', value: formatMagnitude(amplitude(q)) })
  if (x?.openInterest != null) {
    rows.push({ label: '未平倉', value: `${formatCompact(x.openInterest)} ${unit.value}` })
  }
  if (q.limitUp !== null) rows.push({ label: '漲停', value: price(q.limitUp), tone: 'text-up' })
  if (q.limitDown !== null) {
    rows.push({ label: '跌停', value: price(q.limitDown), tone: 'text-down' })
  }
  const year = props.week52
  if (year) {
    const hint = '近 52 週（約 250 個交易日）含今天的'
    rows.push({ label: '52週高', value: price(year.high), hint: `${hint}最高價` })
    rows.push({ label: '52週低', value: price(year.low), hint: `${hint}最低價` })
  }
  return rows
})

/** 內盤 (sold into the bid) vs 外盤 (bought at the ask), as shares of their sum. */
const pressure = computed(() => {
  const inside = props.extras?.inside
  const outside = props.extras?.outside
  if (inside == null || outside == null || inside + outside <= 0) return null
  const insideShare = inside / (inside + outside)
  return { inside, outside, insideShare, outsideShare: 1 - insideShare }
})
const percent = (ratio: number) => `${(ratio * 100).toFixed(1)}%`
</script>

<template>
  <div class="@container">
    <dl class="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs @[30rem]:grid-cols-4 @[30rem]:gap-x-4">
      <div
        v-for="stat in stats"
        :key="stat.label"
        class="flex justify-between gap-2"
        :title="stat.hint"
      >
        <dt class="text-muted-foreground">{{ stat.label }}</dt>
        <dd :class="stat.tone">{{ stat.value }}</dd>
      </div>
    </dl>
    <div v-if="pressure" class="mt-3" aria-label="內外盤">
      <div class="flex justify-between text-2xs">
        <span class="text-down">
          內盤 {{ formatCompact(pressure.inside) }} {{ unit }} · {{ percent(pressure.insideShare) }}
        </span>
        <span class="text-up">
          {{ percent(pressure.outsideShare) }} · {{ formatCompact(pressure.outside) }}
          {{ unit }} 外盤
        </span>
      </div>
      <div class="mt-1 flex h-1 gap-px overflow-hidden rounded-sm">
        <div class="bg-down" :style="{ width: percent(pressure.insideShare) }" />
        <div class="flex-1 bg-up" />
      </div>
    </div>
  </div>
</template>
