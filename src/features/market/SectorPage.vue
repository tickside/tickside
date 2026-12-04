<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue'
import { computed } from 'vue'

import type { InstrumentId } from '@/domain/instrument'
import { change, changeRatio } from '@/domain/quote'
import type { Sector } from '@/domain/sectors'
import { useSectorConstituents, useSectorQuotes } from '@/queries/sectors'
import { formatCompact, formatPercent, formatPrice, trendClass } from '@/ui/format'

import RowsSkeleton from '@/ui/loading/RowsSkeleton.vue'

import QuoteRows, { type QuoteRow } from './QuoteRows.vue'

/** A sector's index and its constituents, best performers first. */
const props = defineProps<{ sector: Sector }>()
const emit = defineEmits<{ back: []; open: [id: InstrumentId] }>()

const index = useSectorQuotes(() => props.sector.market)
const quote = computed(() => index.data.value?.[props.sector.symbol])
const indexRatio = computed(() =>
  quote.value?.prevClose ? quote.value.price / quote.value.prevClose - 1 : null,
)

const constituents = useSectorConstituents(() => props.sector)
const rows = computed<QuoteRow[]>(() =>
  (constituents.data.value ?? [])
    .map((q) => ({
      id: q.id,
      name: q.name,
      price: q.price,
      change: change(q),
      changeRatio: changeRatio(q),
      limitUp: q.price !== null && q.price === q.limitUp,
      limitDown: q.price !== null && q.price === q.limitDown,
      extra: formatCompact(q.volume),
    }))
    .toSorted((a, b) => (b.changeRatio ?? -Infinity) - (a.changeRatio ?? -Infinity)),
)
</script>

<template>
  <article>
    <header class="flex items-center gap-2 px-3 py-2">
      <button
        type="button"
        aria-label="返回"
        class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground"
        @click="emit('back')"
      >
        <ArrowLeft class="size-4" />
      </button>
      <div class="min-w-0 flex-1">
        <h1 class="truncate text-base font-semibold">{{ sector.name }}</h1>
        <p class="text-2xs text-subtle-foreground">
          {{ sector.market === 'tse' ? '上市' : '上櫃' }}類股 · {{ rows.length }} 檔
        </p>
      </div>
      <div v-if="quote" class="shrink-0 text-right" :class="trendClass(indexRatio)">
        <div class="text-xl font-semibold">{{ formatPrice(quote.price) }}</div>
        <div class="text-xs font-medium">{{ formatPercent(indexRatio) }}</div>
      </div>
    </header>
    <QuoteRows
      v-if="rows.length > 0"
      :rows="rows"
      extra-label="成交量"
      @open="emit('open', $event)"
    />
    <p
      v-else-if="constituents.isError.value"
      class="px-3 py-10 text-center text-xs text-muted-foreground"
    >
      無法取得成分股
    </p>
    <RowsSkeleton v-else />
  </article>
</template>
