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
  { id: TX_NEAR, label: '台指期' },
  { id: NASDAQ, label: '那斯達克' },
]

const emit = defineEmits<{ open: [id: InstrumentId] }>()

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
  <!-- Four tiles in a row from 26rem (338 px at the 13 px root): popup and most side panels. -->
  <section class="@container">
    <div class="grid grid-cols-2 gap-1.5 @[26rem]:grid-cols-4">
      <button
        v-for="tile in tiles"
        :key="tile.id"
        type="button"
        class="min-w-0 rounded-md border bg-surface px-2 py-1.5 text-left hover:bg-accent/50"
        @click="emit('open', tile.id)"
      >
        <div class="flex items-baseline justify-between gap-1 text-2xs text-muted-foreground">
          <span class="truncate">{{ tile.label }}</span>
          <span class="shrink-0 text-subtle-foreground">{{ tile.session }}</span>
        </div>
        <template v-if="tile.quote">
          <div class="truncate text-sm font-semibold tabular-nums">
            {{ formatPrice(tile.quote.price) }}
          </div>
          <div class="truncate text-2xs tabular-nums" :class="trendClass(change(tile.quote))">
            {{ formatPercent(changeRatio(tile.quote)) }}
            <span class="hidden @[36rem]:inline">{{ formatSigned(change(tile.quote)) }}</span>
          </div>
        </template>
        <div v-else class="text-sm text-muted-foreground">
          {{ tile.failed ? '無法取得' : '載入中…' }}
        </div>
      </button>
    </div>
  </section>
</template>
