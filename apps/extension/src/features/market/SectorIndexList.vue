<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'
import { computed } from 'vue'

import { sharesOfTotal } from '@tickside/core/compute/quote-metrics'
import { sectorsOf, type Sector } from '@tickside/core/domain/sectors'
import { useSectorQuotes } from '@/queries/sectors'
import { formatCompact, formatPercent, formatPrice, trendClass } from '@/ui/format'
import Skeleton from '@/ui/loading/Skeleton.vue'
import { describeFailure } from '@/queries/errors'
import ErrorState from '@/ui/loading/ErrorState.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

/** The sector indices of one market, best first, with each one's share of the turnover. */
const props = defineProps<{ market: 'tse' | 'otc' }>()
const emit = defineEmits<{ select: [sector: Sector] }>()

const quotes = useSectorQuotes(() => props.market)

/** Sorted by today's move, best first; each row's bar is scaled to the largest move. */
const rows = computed(() => {
  const data = quotes.data.value ?? {}
  const list = sectorsOf(props.market).flatMap((sector) => {
    const quote = data[sector.symbol]
    if (!quote) return []
    const ratio = quote.prevClose ? quote.price / quote.prevClose - 1 : 0
    return [{ sector, quote, ratio }]
  })
  const scale = Math.max(0.005, ...list.map((row) => Math.abs(row.ratio)))
  // Out of the listed sectors' own total, so the column adds up to 100% without another request.
  const shares = sharesOfTotal(list.map((row) => row.quote.turnover))
  return list
    .map((row, index) => ({ ...row, share: shares[index] ?? null }))
    .toSorted((a, b) => b.ratio - a.ratio)
    .map((row) => ({ ...row, bar: `${(Math.abs(row.ratio) / scale) * 50}%` }))
})

const marketLabel = computed(() => (props.market === 'otc' ? '上櫃' : '上市'))
const shareHint = computed(
  () =>
    `成交比重：類股成交值占這裡列出的${marketLabel.value}類股合計的比例，不是占整個市場${props.market === 'otc' ? '（有些上櫃類股沒有指數，不在清單裡，所以各類比重會偏高）' : '（不含 ETF、權證等沒有類股指數的商品）'}；下方是成交值`,
)
/** Whole percent from 10%, one decimal below; a sliver under 0.1% does not read as 0. */
const sharePercent = (share: number | null) => {
  if (share === null) return '—'
  if (share > 0 && share < 0.001) return '<0.1%'
  return `${(share * 100).toFixed(share >= 0.1 ? 0 : 1)}%`
}
</script>

<template>
  <div>
    <div
      class="sticky top-[var(--page-header-height,0px)] z-[1] flex h-6 items-center gap-2 border-y bg-background px-3 text-2xs text-subtle-foreground"
    >
      <span class="w-20 shrink-0">類股</span>
      <span class="flex-1 text-center">漲跌幅</span>
      <Tooltip :text="shareHint">
        <span class="w-14 shrink-0 text-right">成交比重</span>
      </Tooltip>
      <span class="w-3.5 shrink-0" />
    </div>
    <ul v-if="rows.length > 0" class="divide-y">
      <li v-for="row in rows" :key="row.sector.id">
        <button
          type="button"
          class="flex h-10 w-full items-center gap-2 px-3 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-offset-[-2px]"
          @click="emit('select', row.sector)"
        >
          <span class="w-20 shrink-0">
            <span class="block truncate text-sm font-medium">{{ row.sector.name }}</span>
            <span class="block text-2xs text-subtle-foreground">{{
              formatPrice(row.quote.price)
            }}</span>
          </span>
          <!-- Diverging bar around the zero line: gains grow right, losses grow left. -->
          <span class="relative flex h-5 min-w-0 flex-1 items-center" aria-hidden="true">
            <span class="absolute inset-y-0 left-1/2 w-px bg-border" />
            <span
              class="absolute h-2.5 rounded-xs"
              :class="row.ratio >= 0 ? 'left-1/2 bg-up' : 'right-1/2 bg-down'"
              :style="{ width: row.bar }"
            />
          </span>
          <span class="w-12 shrink-0 text-right text-xs font-medium" :class="trendClass(row.ratio)">
            {{ formatPercent(row.ratio) }}
          </span>
          <Tooltip :text="shareHint">
            <span class="w-14 shrink-0 text-right">
              <span class="block text-xs">{{ sharePercent(row.share) }}</span>
              <span class="block text-2xs text-muted-foreground">{{
                formatCompact(row.quote.turnover)
              }}</span>
            </span>
          </Tooltip>
          <ChevronRight class="size-3.5 shrink-0 text-subtle-foreground" />
        </button>
      </li>
    </ul>
    <ErrorState
      v-else-if="quotes.isError.value"
      title="無法取得類股"
      :detail="describeFailure(quotes.error.value, quotes.dataUpdatedAt.value)"
      @retry="quotes.refetch()"
    />
    <!-- The rows' own shape (40 px, name over index, bar, change, share): not a quote list. -->
    <ul v-else class="divide-y" aria-label="載入中" role="status">
      <li v-for="n in 10" :key="n" class="flex h-10 items-center gap-2 px-3" aria-hidden="true">
        <span class="w-20 shrink-0 space-y-1.5">
          <Skeleton class="h-3.5 w-14" />
          <Skeleton class="h-2.5 w-12" />
        </span>
        <span class="flex min-w-0 flex-1 justify-center"><span class="h-5 w-px bg-border" /></span>
        <span class="flex w-12 shrink-0 justify-end"><Skeleton class="h-3 w-10" /></span>
        <span class="w-14 shrink-0 space-y-1.5">
          <Skeleton class="ml-auto h-3 w-9" />
          <Skeleton class="ml-auto h-2.5 w-7" />
        </span>
        <span class="size-3.5 shrink-0" />
      </li>
    </ul>
  </div>
</template>
