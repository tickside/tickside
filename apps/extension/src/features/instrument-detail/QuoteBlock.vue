<script setup lang="ts">
import { computed } from 'vue'

import type { IntradayFigures } from '@tickside/core/compute/quote-metrics'
import { navPremium } from '@tickside/core/compute/quote-metrics'
import { week52Range } from '@tickside/core/compute/technical'
import type { QuoteExtras } from '@tickside/core/domain/fundamentals'
import { isEtf, venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf } from '@tickside/core/domain/market'
import type { Quote } from '@tickside/core/domain/quote'
import { useEtfNav } from '@/queries/etf-nav'
import { useDailyReferences } from '@/queries/technical'
import Skeleton from '@/ui/loading/Skeleton.vue'

import { fitsAllFigures } from './quote-rows'
import QuoteStats from './QuoteStats.vue'

/**
 * The quote figures wherever the detail page shows them (報價, the expanded 走勢). Its extra
 * requests live here so they run only while it is on screen: 52週高低 needs daily history (the
 * full grid only), an ETF's 折溢價 its issuer's estimated NAV (shared with 基本〔概況〕).
 */
const props = defineProps<{
  instrumentId: InstrumentId
  quote?: Quote
  extras?: QuoteExtras | null
  figures?: IntradayFigures | null
  compact?: boolean
  /** How many figures the space holds (a half zone); see `QuoteStats`. */
  fit?: number
}>()

const hasYearRange = computed(() => {
  const venue = venueOf(props.instrumentId)
  return venue === 'tse' || venue === 'otc'
})
// The page is keyed by instrument, so whether it is an ETF never changes under this component.
const etf = isEtf(props.instrumentId)

// Every figure, or the everyday ones: decided counting 52週 and 折溢價 before they arrive, so
// the grid does not shrink when they land and the daily history is fetched only to be shown.
const full = computed(() => {
  if (props.compact) return false
  if (props.fit === undefined) return true
  if (!props.quote) return false
  return fitsAllFigures(
    {
      instrumentId: props.instrumentId,
      quote: props.quote,
      extras: props.extras,
      figures: props.figures,
    },
    props.fit,
    { week52: hasYearRange.value, premium: etf },
  )
})
const daily = useDailyReferences(
  () => [props.instrumentId],
  () => hasYearRange.value && full.value,
)
const week52 = computed(() => {
  const reference = daily.data.value?.[props.instrumentId]
  return reference && props.quote && hasYearRange.value && full.value
    ? week52Range(reference, props.quote, marketOf(props.instrumentId).timeZone)
    : null
})

const nav = etf ? useEtfNav(() => props.instrumentId) : null
const premium = computed(() => (nav?.data.value ? navPremium(nav.data.value, props.quote) : null))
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
    :compact="!full"
  />
  <div v-else class="grid grid-cols-2 gap-x-6 gap-y-2.5 py-0.5" aria-label="載入中">
    <div v-for="n in compact ? 6 : 8" :key="n" class="flex justify-between gap-2">
      <Skeleton class="h-3 w-8" />
      <Skeleton class="h-3 w-14" />
    </div>
  </div>
</template>
