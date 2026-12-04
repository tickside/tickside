<script setup lang="ts">
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed } from 'vue'

import { NASDAQ, TAIEX, TPEX_INDEX, TX_NEAR, type InstrumentId } from '@/domain/instrument'
import { activeSession, marketOf, zonedClock } from '@/domain/market'
import { change, changeRatio } from '@/domain/quote'
import { useMarketCalendars } from '@/queries/calendars'
import { quoteSourceOf, useQuotes } from '@/queries/quotes'
import { formatPercent, formatPrice, formatSigned, trendClass } from '@/ui/format'

const TILES: { id: InstrumentId; label: string }[] = [
  { id: TAIEX, label: '加權' },
  { id: TPEX_INDEX, label: '櫃買' },
  { id: TX_NEAR, label: '台指期近一' },
  { id: NASDAQ, label: '那斯達克' },
]

const { data, errors } = useQuotes(TILES.map((tile) => tile.id))
const calendars = useMarketCalendars()
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })

function sessionLabel(id: InstrumentId): string {
  const market = marketOf(id)
  const holidays = calendars.value[market.venue]
  if (holidays.has(zonedClock(now.value, market.timeZone).date)) return '休市'
  return activeSession(market, now.value, { holidays })?.name ?? '收盤'
}

const tiles = computed(() =>
  TILES.map(({ id, label }) => {
    const quote = data.value[id]
    return {
      id,
      label,
      quote,
      session: sessionLabel(id),
      failed: !quote && errors.value[quoteSourceOf(id)] != null,
    }
  }),
)
</script>

<template>
  <section class="grid grid-cols-2 gap-2">
    <div v-for="tile in tiles" :key="tile.id" class="rounded-md border bg-surface px-3 py-2">
      <div class="flex items-center justify-between text-xs text-muted-foreground">
        <span>{{ tile.label }}</span>
        <span class="text-2xs text-subtle-foreground">{{ tile.session }}</span>
      </div>
      <template v-if="tile.quote">
        <div class="text-lg font-semibold tabular-nums">{{ formatPrice(tile.quote.price) }}</div>
        <div class="text-xs tabular-nums" :class="trendClass(change(tile.quote))">
          {{ formatSigned(change(tile.quote)) }} ({{ formatPercent(changeRatio(tile.quote)) }})
        </div>
      </template>
      <div v-else class="text-lg text-muted-foreground">
        {{ tile.failed ? '無法取得' : '載入中…' }}
      </div>
    </div>
  </section>
</template>
