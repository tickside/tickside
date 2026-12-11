<script setup lang="ts">
import { computed } from 'vue'

import type { IntradayFigures } from '@tickside/core/compute/quote-metrics'
import { navPremium } from '@tickside/core/compute/quote-metrics'
import { week52Range } from '@tickside/core/compute/technical'
import type { QuoteExtras } from '@tickside/core/domain/fundamentals'
import { isEtf, venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf } from '@tickside/core/domain/market'
import type { Quote } from '@tickside/core/domain/quote'
import { useCompanyProfile } from '@/queries/company-profile'
import { useEtfNav } from '@/queries/etf-nav'
import { useDailyReferences } from '@/queries/technical'
import Skeleton from '@/ui/loading/Skeleton.vue'

import { hasShareCount, sharesOf } from './quote-rows'
import QuoteStats from './QuoteStats.vue'

/**
 * The quote figures wherever the detail page shows them (報價, the expanded 走勢). Its extra
 * requests live here so they run only while it is on screen: 52週高低 needs daily history, an ETF's
 * 折溢價 its issuer's estimated NAV (shared with 基本〔概況〕), a stock's 市值 and 週轉率 its share
 * count (shared with 基本〔公司〕).
 */
const props = defineProps<{
  instrumentId: InstrumentId
  quote?: Quote
  extras?: QuoteExtras | null
  figures?: IntradayFigures | null
}>()

const hasYearRange = computed(() => {
  const venue = venueOf(props.instrumentId)
  return venue === 'tse' || venue === 'otc'
})
// The page is keyed by instrument, so whether it is an ETF never changes under this component.
const etf = isEtf(props.instrumentId)

const daily = useDailyReferences(
  () => [props.instrumentId],
  () => hasYearRange.value,
)
const week52 = computed(() => {
  const reference = daily.data.value?.[props.instrumentId]
  return reference && props.quote && hasYearRange.value
    ? week52Range(reference, props.quote, marketOf(props.instrumentId).timeZone)
    : null
})

const nav = etf ? useEtfNav(() => props.instrumentId) : null
const premium = computed(() => (nav?.data.value ? navPremium(nav.data.value, props.quote) : null))

// 市值 and 週轉率 need the share count: a common stock's only (quote-rows.ts says which).
const company = useCompanyProfile(
  () => props.instrumentId,
  () => hasShareCount(props.instrumentId),
)
const shares = computed(() => sharesOf(company.data.value))
</script>

<template>
  <QuoteStats
    v-if="quote"
    :instrument-id="instrumentId"
    :quote="quote"
    :extras="extras"
    :figures="figures"
    :week52="week52"
    :premium="premium"
    :shares="shares"
  />
  <div v-else class="grid grid-cols-2 gap-x-6 gap-y-2.5 py-0.5" aria-label="載入中">
    <div v-for="n in 8" :key="n" class="flex justify-between gap-2">
      <Skeleton class="h-3 w-8" />
      <Skeleton class="h-3 w-14" />
    </div>
  </div>
</template>
