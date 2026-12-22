<script setup lang="ts">
import { computed } from 'vue'

import { groupBreadth } from '@tickside/core/compute/group-breadth'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Sector } from '@tickside/core/domain/sectors'
import { useSectorConstituents, useSectorQuotes } from '@/queries/sectors'
import { formatPercent, formatPrice, trendClass } from '@/ui/format'

import RowsSkeleton from '@/ui/loading/RowsSkeleton.vue'

import CurrentGroupPicker from '@/features/watchlist/CurrentGroupPicker.vue'
import PageHeader from '@/ui/page/PageHeader.vue'
import { describeFailure } from '@/queries/errors'
import ErrorState from '@/ui/loading/ErrorState.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import GroupBreadthStrip from './GroupBreadthStrip.vue'
import { constituentRows } from './group-view'
import QuoteRows from './QuoteRows.vue'

/** A sector's index and its constituents, best performers first. */
const props = defineProps<{ sector: Sector }>()
const emit = defineEmits<{ back: []; open: [id: InstrumentId] }>()

const index = useSectorQuotes(() => props.sector.market)
const quote = computed(() => index.data.value?.[props.sector.symbol])
const indexRatio = computed(() =>
  quote.value?.prevClose ? quote.value.price / quote.value.prevClose - 1 : null,
)

const constituents = useSectorConstituents(() => props.sector)
const rows = computed(() => constituentRows(constituents.data.value ?? [], false))
const breadth = computed(() =>
  constituents.data.value?.length ? groupBreadth(constituents.data.value) : null,
)
</script>

<template>
  <article>
    <PageHeader :title="sector.name" @back="emit('back')">
      <template #subtitle>
        {{ sector.market === 'tse' ? '上市' : '上櫃' }}類股 · {{ rows.length }} 檔
      </template>
      <Tooltip v-if="quote" text="類股指數（發行量加權，大型股的份量重）">
        <div class="shrink-0 text-right" :class="trendClass(indexRatio)">
          <div class="text-xl font-semibold">{{ formatPrice(quote.price) }}</div>
          <div class="text-xs font-medium">{{ formatPercent(indexRatio) }}</div>
        </div>
      </Tooltip>
    </PageHeader>
    <!-- The index weighs by market value; the equal-weighted figures show how wide the move is. -->
    <GroupBreadthStrip v-if="breadth" :breadth="breadth" :total="rows.length" show-mean />
    <div class="flex h-9 items-center px-3">
      <span class="text-2xs font-medium text-muted-foreground">成分股</span>
      <span class="flex-1" />
      <CurrentGroupPicker />
    </div>
    <QuoteRows
      v-if="rows.length > 0"
      :rows="rows"
      extra-label="成交張"
      @open="emit('open', $event)"
    />
    <ErrorState
      v-else-if="constituents.isError.value"
      title="無法取得成分股"
      :detail="describeFailure(constituents.error.value, constituents.dataUpdatedAt.value)"
      @retry="constituents.refetch()"
    />
    <RowsSkeleton v-else extra-label="成交張" />
  </article>
</template>
