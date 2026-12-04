<script setup lang="ts">
import { computed } from 'vue'

import {
  exRightsLabel,
  upcomingEvents,
  type ExRightsEvent,
  type QuoteExtras,
  type Valuation,
} from '@/domain/fundamentals'
import type { InstrumentId } from '@/domain/instrument'
import { marketOf, taipeiDate } from '@/domain/market'
import { formatCompact, formatPriceOf } from '@/ui/format'

/**
 * Valuation and corporate events: exchange-published P/E, yield and P/B for Taiwan stocks, trailing
 * figures from Yahoo for US stocks, and the next announced ex-rights / ex-dividend dates.
 * Renders nothing when the instrument has none of these (futures, indices).
 */
const props = defineProps<{
  instrumentId: InstrumentId
  valuation: Valuation | null
  exRights: readonly ExRightsEvent[]
  extras?: QuoteExtras | null
}>()

const fixed = (value: number | null, digits = 2) => (value === null ? '—' : value.toFixed(digits))
const percent = (ratio: number | null) => (ratio === null ? '—' : `${(ratio * 100).toFixed(2)}%`)
const shortDate = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`

const stats = computed(() => {
  const v = props.valuation
  if (v) {
    return [
      { label: '本益比', value: fixed(v.pe) },
      { label: '殖利率', value: percent(v.dividendYield) },
      { label: '淨值比', value: fixed(v.pb) },
    ]
  }
  const x = props.extras
  if (x && (x.pe !== null || x.eps !== null || x.marketCap !== null)) {
    const price = (value: number | null) => formatPriceOf(props.instrumentId, value)
    const currency = marketOf(props.instrumentId).currency === 'USD' ? '美元' : '元'
    return [
      { label: '本益比', value: fixed(x.pe) },
      { label: 'EPS', value: fixed(x.eps) },
      {
        label: '市值',
        value: x.marketCap === null ? '—' : `${formatCompact(x.marketCap)}${currency}`,
      },
      { label: '52 週高', value: price(x.high52) },
      { label: '52 週低', value: price(x.low52) },
    ]
  }
  return []
})

const today = taipeiDate(new Date())
const daysUntil = (iso: string) =>
  Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)

const events = computed(() =>
  upcomingEvents(props.exRights, today).map((event) => {
    const days = daysUntil(event.date)
    const parts: string[] = []
    if (event.cashDividend !== null) parts.push(`現金 ${event.cashDividend.toFixed(2)} 元`)
    if (event.stockDividend !== null) {
      parts.push(`每千股配 ${(event.stockDividend * 1000).toFixed(1)} 股`)
    }
    if (event.subscription) {
      const price = event.subscription.price === null ? '' : ` @ ${event.subscription.price} 元`
      parts.push(`現增每千股 ${(event.subscription.ratio * 1000).toFixed(1)} 股${price}`)
    }
    return {
      key: `${event.date}-${parts.join()}`,
      label: exRightsLabel(event),
      date: shortDate(event.date),
      when: days === 0 ? '今天' : `還有 ${days} 天`,
      detail: parts.length > 0 ? parts.join('、') : '金額未公布',
    }
  }),
)
</script>

<template>
  <section
    v-if="stats.length > 0 || events.length > 0"
    aria-labelledby="detail-valuation"
    class="border-t"
  >
    <h2
      id="detail-valuation"
      class="flex h-8 items-center justify-between px-3 text-2xs font-medium text-muted-foreground"
    >
      評價
      <span v-if="valuation" class="font-normal text-subtle-foreground">
        依 {{ shortDate(valuation.date) }} 收盤價
      </span>
    </h2>
    <div class="@container px-3 pb-3">
      <dl
        v-if="stats.length > 0"
        class="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs @[30rem]:grid-cols-4 @[30rem]:gap-x-4"
      >
        <div v-for="stat in stats" :key="stat.label" class="flex justify-between gap-2">
          <dt class="text-muted-foreground">{{ stat.label }}</dt>
          <dd>{{ stat.value }}</dd>
        </div>
      </dl>
      <ul v-if="events.length > 0" class="mt-3 space-y-1 text-xs">
        <li v-for="event in events" :key="event.key" class="flex items-baseline gap-2">
          <span class="font-medium">{{ event.label }} {{ event.date }}</span>
          <span class="text-2xs text-subtle-foreground">{{ event.when }}</span>
          <span class="min-w-0 flex-1 truncate text-right text-muted-foreground">{{
            event.detail
          }}</span>
        </li>
      </ul>
    </div>
  </section>
</template>
