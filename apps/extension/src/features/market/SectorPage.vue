<script setup lang="ts">
import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { change, changeRatio } from '@tickside/core/domain/quote'
import type { Sector } from '@tickside/core/domain/sectors'
import { useSectorConstituents, useSectorQuotes } from '@/queries/sectors'
import { formatCompact, formatPercent, formatPrice, trendClass } from '@/ui/format'

import RowsSkeleton from '@/ui/loading/RowsSkeleton.vue'

import CurrentGroupPicker from '@/features/watchlist/CurrentGroupPicker.vue'
import PageHeader from '@/ui/page/PageHeader.vue'
import { describeFailure } from '@/queries/errors'
import ErrorState from '@/ui/loading/ErrorState.vue'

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
    <PageHeader :title="sector.name" @back="emit('back')">
      <template #subtitle>
        {{ sector.market === 'tse' ? '上市' : '上櫃' }}類股 · {{ rows.length }} 檔
      </template>
      <div v-if="quote" class="shrink-0 text-right" :class="trendClass(indexRatio)">
        <div class="text-xl font-semibold">{{ formatPrice(quote.price) }}</div>
        <div class="text-xs font-medium">{{ formatPercent(indexRatio) }}</div>
      </div>
    </PageHeader>
    <div class="flex h-9 items-center px-3">
      <span class="text-2xs font-medium text-muted-foreground">成分股</span>
      <span class="flex-1" />
      <CurrentGroupPicker />
    </div>
    <QuoteRows
      v-if="rows.length > 0"
      :rows="rows"
      extra-label="成交量"
      @open="emit('open', $event)"
    />
    <ErrorState
      v-else-if="constituents.isError.value"
      title="無法取得成分股"
      :detail="describeFailure(constituents.error.value, constituents.dataUpdatedAt.value)"
      @retry="constituents.refetch()"
    />
    <RowsSkeleton v-else />
  </article>
</template>
