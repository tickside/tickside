<script setup lang="ts">
import { computed } from 'vue'

import type { InstrumentId } from '@/domain/instrument'
import type { RankEntry, RankingKind } from '@/domain/ranking'
import { useRanking } from '@/queries/rankings'
import { useUi } from '@/stores/ui'
import { cn } from '@/ui/cn'
import { formatCompact, formatMagnitude } from '@/ui/format'

import RowsSkeleton from '@/ui/loading/RowsSkeleton.vue'

import QuoteRows, { type QuoteRow } from './QuoteRows.vue'

const emit = defineEmits<{ open: [id: InstrumentId] }>()

const KINDS: { id: RankingKind; label: string; extra: string; value: (e: RankEntry) => string }[] =
  [
    { id: 'gainers', label: '漲幅', extra: '成交量', value: (e) => `${formatCompact(e.volume)}` },
    { id: 'losers', label: '跌幅', extra: '成交量', value: (e) => `${formatCompact(e.volume)}` },
    { id: 'volume', label: '成交量', extra: '成交量', value: (e) => `${formatCompact(e.volume)}` },
    { id: 'turnover', label: '成交值', extra: '成交值', value: (e) => formatCompact(e.turnover) },
    { id: 'amplitude', label: '振幅', extra: '振幅', value: (e) => formatMagnitude(e.amplitude) },
    { id: 'foreign', label: '外資', extra: '買超張', value: (e) => formatCompact(e.netBuy) },
    { id: 'trust', label: '投信', extra: '買超張', value: (e) => formatCompact(e.netBuy) },
    { id: 'dealer', label: '自營商', extra: '買超張', value: (e) => formatCompact(e.netBuy) },
  ]
const MARKETS = [
  { id: 'tse', label: '上市' },
  { id: 'otc', label: '上櫃' },
] as const

const ui = useUi()
const kind = computed(() => KINDS.find((k) => k.id === ui.state.value.rankingKind) ?? KINDS[0]!)
const market = computed(() => (ui.state.value.twMarket === 'otc' ? 'otc' : 'tse'))

const ranking = useRanking(
  () => kind.value.id,
  () => market.value,
)
const rows = computed<QuoteRow[]>(() =>
  (ranking.data.value?.entries ?? []).map((entry) => ({
    ...entry,
    extra: kind.value.value(entry),
  })),
)

const timeFormat = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const dateFormat = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  month: 'numeric',
  day: 'numeric',
})
const asOf = computed(() => {
  const at = ranking.data.value?.asOf
  if (!at) return ''
  return ['foreign', 'trust', 'dealer'].includes(kind.value.id)
    ? `${dateFormat.format(at)} 資料`
    : `${timeFormat.format(at)} 排行`
})

const tab = (active: boolean) =>
  cn(
    'h-6 shrink-0 rounded-md px-2 text-xs transition-colors',
    active
      ? 'bg-accent font-medium text-foreground'
      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
  )
</script>

<template>
  <section aria-label="排行">
    <div class="flex h-10 items-center gap-1 px-3">
      <button
        v-for="m in MARKETS"
        :key="m.id"
        type="button"
        :aria-pressed="m.id === market"
        :class="tab(m.id === market)"
        @click="ui.set('twMarket', m.id)"
      >
        {{ m.label }}
      </button>
      <span class="flex-1" />
      <span class="text-2xs text-subtle-foreground">{{ asOf }}</span>
    </div>
    <nav
      class="flex h-8 [scrollbar-width:none] items-start gap-1 overflow-x-auto px-3"
      aria-label="排行種類"
    >
      <button
        v-for="k in KINDS"
        :key="k.id"
        type="button"
        :aria-pressed="k.id === kind.id"
        :class="tab(k.id === kind.id)"
        @click="ui.set('rankingKind', k.id)"
      >
        {{ k.label }}
      </button>
    </nav>
    <QuoteRows
      v-if="rows.length > 0"
      :rows="rows"
      :extra-label="kind.extra"
      numbered
      @open="emit('open', $event)"
    />
    <p
      v-else-if="ranking.isError.value"
      class="px-3 py-10 text-center text-xs text-muted-foreground"
    >
      無法取得排行
    </p>
    <RowsSkeleton v-else />
  </section>
</template>
