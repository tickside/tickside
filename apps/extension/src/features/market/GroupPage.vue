<script setup lang="ts">
import { computed } from 'vue'

import { groupBreadth } from '@tickside/core/compute/group-breadth'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { STOCK_GROUP_LABELS, type StockGroup } from '@tickside/core/domain/stock-groups'
import { describeFailure } from '@/queries/errors'
import { useGroupConstituents } from '@/queries/sectors'
import { formatPercent, trendClass } from '@/ui/format'
import ErrorState from '@/ui/loading/ErrorState.vue'
import RowsSkeleton from '@/ui/loading/RowsSkeleton.vue'
import PageHeader from '@/ui/page/PageHeader.vue'

import CurrentGroupPicker from '@/features/watchlist/CurrentGroupPicker.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import GroupBreadthStrip from './GroupBreadthStrip.vue'
import { constituentRows } from './group-view'
import { MEAN_HINT } from './group-summary'
import QuoteRows from './QuoteRows.vue'

/**
 * A concept, business group or electronics industry: no index exists, so the header carries the
 * constituents' equal-weighted mean, named as such; below it the breadth and the constituents,
 * listed and OTC together, best first.
 */
const props = defineProps<{ group: StockGroup }>()
const emit = defineEmits<{ back: []; open: [id: InstrumentId] }>()

const constituents = useGroupConstituents(() => props.group)
const rows = computed(() => constituentRows(constituents.data.value ?? [], true))
const breadth = computed(() =>
  constituents.data.value?.length ? groupBreadth(constituents.data.value) : null,
)
const label = computed(() => STOCK_GROUP_LABELS[props.group.kind])
</script>

<template>
  <article>
    <PageHeader :title="group.name" @back="emit('back')">
      <template #subtitle>
        {{ label }}{{ constituents.data.value ? ` · ${rows.length} 檔 · 上市櫃，不含興櫃` : '' }}
      </template>
      <Tooltip v-if="breadth" :text="MEAN_HINT">
        <div class="shrink-0 text-right">
          <div class="text-xl font-semibold" :class="trendClass(breadth.meanChange)">
            {{ formatPercent(breadth.meanChange) }}
          </div>
          <div class="text-2xs text-subtle-foreground">簡單平均 · 非指數</div>
        </div>
      </Tooltip>
    </PageHeader>
    <GroupBreadthStrip v-if="breadth" :breadth="breadth" :total="rows.length" />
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
    <p
      v-else-if="constituents.isSuccess.value"
      class="px-3 py-6 text-center text-xs text-muted-foreground"
    >
      Yahoo 股市沒有列出這個{{ label }}的成分股
    </p>
    <RowsSkeleton v-else extra-label="成交張" />
  </article>
</template>
