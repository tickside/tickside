<script setup lang="ts">
import { computed } from 'vue'

import { chipsSummary } from '@tickside/core/compute/stock-features/chips-summary'
import {
  brokerSeries,
  holderSeries,
  institutionalSeries,
  marginSeries,
} from '@tickside/core/compute/stock-features/history'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { useStockBrokers, useStockInstitutional, useStockMargin } from '@/queries/chips'
import { useMajorHolderHistory } from '@/queries/holder-history'

import { chipsLine } from '../chips-line'
import StateLine from '../StateLine.vue'

/**
 * What the four 籌碼 sub-tabs amount to together, above whichever is shown. It reads the same
 * queries they do, so what it fetched is there when they are opened.
 */
const props = defineProps<{ instrumentId: InstrumentId }>()

const id = () => props.instrumentId
const institutional = useStockInstitutional(id)
const margin = useStockMargin(id)
const brokers = useStockBrokers(id)
const { history: holders } = useMajorHolderHistory(id, 0)

/** Said once, when all of it is known, rather than reworded as each part comes. */
const checking = computed(
  () =>
    [institutional, margin, brokers].some((query) => query.isLoading.value) ||
    holders.value.loading > 0,
)
const missing = computed(() => [
  ...(institutional.isLoadingError.value ? ['法人'] : []),
  ...(margin.isLoadingError.value ? ['融資'] : []),
  // Without the volumes there is no telling which side the branches are on.
  ...(brokers.isLoadingError.value || brokers.data.value?.volumeMissing ? ['主力'] : []),
  ...(holders.value.error ? ['大戶'] : []),
])
const text = computed(() => {
  if (checking.value) return null
  const flows = brokers.data.value
  return chipsLine(
    chipsSummary({
      institutional: institutionalSeries(institutional.data.value?.days ?? []),
      margin: marginSeries(margin.data.value?.days ?? []),
      brokers: flows ? brokerSeries(flows.days, flows.volumes) : null,
      holders: holderSeries(holders.value.weeks),
    }),
    missing.value,
  )
})
</script>

<template>
  <!-- Its height while the parts come in: most stocks have something to say. -->
  <div v-if="checking" class="h-9" aria-hidden="true" />
  <StateLine v-else-if="text" :text="text" class="pt-2" />
</template>
