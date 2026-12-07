<script setup lang="ts">
import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { useStockHolders } from '@/queries/chips'

import ChipsState from './ChipsState.vue'
import { formatCount, formatRatio, shortDate } from './chips-format'
import { CHIPS_GRID as grid } from './grid'
import PostCloseHeading from './PostCloseHeading.vue'

/** TDCC's weekly 集保股權分散: the big and small holders' shares, and the holder count. */
const props = defineProps<{ instrumentId: InstrumentId }>()

const holders = useStockHolders(() => props.instrumentId)

const rows = computed(() => {
  const c = holders.data.value?.concentration
  if (!c) return []
  return [
    {
      label: '1,000 張以上',
      ratio: formatRatio(c.over1000Lots.ratio),
      holders: formatCount(c.over1000Lots.holders),
    },
    {
      label: '400 張以上',
      ratio: formatRatio(c.over400Lots.ratio),
      holders: formatCount(c.over400Lots.holders),
    },
    {
      label: '10 張以下',
      ratio: formatRatio(c.upTo10Lots.ratio),
      holders: formatCount(c.upTo10Lots.holders),
    },
  ]
})
</script>

<template>
  <section aria-labelledby="chips-holders">
    <PostCloseHeading
      id="chips-holders"
      title="集保股權分散"
      :note="
        holders.data.value
          ? { date: shortDate(holders.data.value.distribution.date), note: null, late: false }
          : null
      "
      cadence="每週更新"
    />
    <template v-if="holders.data.value">
      <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
        <span class="col-span-3">持股</span>
        <span class="text-right">占集保</span>
        <!-- The unit sits in the header: `3,292,655 人` would overflow a 320 px panel. -->
        <span class="text-right">人數（人）</span>
      </div>
      <div v-for="row in rows" :key="row.label" :class="grid" class="h-6 text-xs">
        <span class="col-span-3 text-muted-foreground">{{ row.label }}</span>
        <span class="text-right">{{ row.ratio }}</span>
        <span class="text-right">{{ row.holders }}</span>
      </div>
      <div :class="grid" class="h-6 border-t text-xs">
        <span class="col-span-4 text-muted-foreground">股東人數</span>
        <span class="text-right">
          {{ formatCount(holders.data.value.concentration.totalHolders) }}
        </span>
      </div>
    </template>
    <ChipsState
      v-else
      :pending="holders.isPending.value"
      :error="holders.error.value"
      error-title="無法取得集保資料"
      empty="集保沒有這檔的股權分散資料"
      @retry="holders.refetch()"
    />
  </section>
</template>
