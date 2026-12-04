<script setup lang="ts">
import { computed } from 'vue'

import { NASDAQ, TAIEX, TPEX_INDEX, TX_NEAR, type InstrumentId } from '@/domain/instrument'
import { change, changeRatio } from '@/domain/quote'
import { useMarketPhases } from '@/queries/market-phase'
import { quoteSourceOf, useQuotes } from '@/queries/quotes'
import { formatChangeOf, formatPercent, formatPriceOf, trendClass } from '@/ui/format'

const TILES: { id: InstrumentId; label: string }[] = [
  { id: TAIEX, label: '加權' },
  { id: TPEX_INDEX, label: '櫃買' },
  { id: TX_NEAR, label: '台指期' },
  { id: NASDAQ, label: '那斯達克' },
]

const emit = defineEmits<{ open: [id: InstrumentId] }>()

const { data, errors } = useQuotes(TILES.map((tile) => tile.id))
const phaseOf = useMarketPhases()

const tiles = computed(() =>
  TILES.map(({ id, label }) => {
    const quote = data.value[id]
    return {
      id,
      label,
      quote,
      phase: phaseOf.value(id),
      failed: !quote && errors.value[quoteSourceOf(id)] != null,
    }
  }),
)
</script>

<template>
  <!-- Four columns from 21rem (336 px), 2 × 2 below; hairlines come from the 1px grid gap. -->
  <section class="@container border-b">
    <div class="grid grid-cols-2 gap-px bg-border @[21rem]:grid-cols-4">
      <button
        v-for="tile in tiles"
        :key="tile.id"
        type="button"
        class="min-w-0 bg-background px-3 py-2 text-left transition-colors hover:bg-accent"
        @click="emit('open', tile.id)"
      >
        <div class="flex items-baseline justify-between gap-1 text-2xs">
          <span class="truncate font-medium text-muted-foreground">{{ tile.label }}</span>
          <span
            class="shrink-0"
            :class="tile.phase.trading ? 'text-muted-foreground' : 'text-subtle-foreground'"
          >
            {{ tile.phase.label }}
          </span>
        </div>
        <template v-if="tile.quote">
          <div class="mt-0.5 truncate text-base font-semibold">
            {{ formatPriceOf(tile.id, tile.quote.price) }}
          </div>
          <div class="truncate text-xs" :class="trendClass(change(tile.quote))">
            {{ formatPercent(changeRatio(tile.quote)) }}
            <span class="hidden @[36rem]:inline">
              {{ formatChangeOf(tile.id, change(tile.quote), tile.quote.prevClose) }}
            </span>
          </div>
        </template>
        <div v-else-if="tile.failed" class="mt-0.5 text-sm leading-9 text-subtle-foreground">
          無法取得
        </div>
        <div v-else class="mt-1.5 space-y-2" aria-label="載入中">
          <div
            class="h-3.5 w-16 animate-pulse rounded-sm bg-surface-sunken motion-reduce:animate-none"
          />
          <div
            class="h-2.5 w-10 animate-pulse rounded-sm bg-surface-sunken motion-reduce:animate-none"
          />
        </div>
      </button>
    </div>
  </section>
</template>
