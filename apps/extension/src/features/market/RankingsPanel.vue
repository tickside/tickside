<script setup lang="ts">
import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { RankEntry, RankingKind } from '@tickside/core/domain/ranking'
import { useRanking } from '@/queries/rankings'
import { useUi } from '@/stores/ui'
import { cn } from '@/ui/cn'
import { formatCompact, formatMagnitude } from '@/ui/format'

import RowsSkeleton from '@/ui/loading/RowsSkeleton.vue'

import CurrentGroupPicker from '@/features/watchlist/CurrentGroupPicker.vue'
import { describeFailure } from '@/queries/errors'
import ErrorState from '@/ui/loading/ErrorState.vue'

import QuoteRows, { type QuoteRow } from './QuoteRows.vue'

const emit = defineEmits<{ open: [id: InstrumentId] }>()

// Two families, so each row of choices stays short: price and volume, and institutional flows.
const KINDS: {
  id: RankingKind
  family: 'price' | 'institution'
  label: string
  extra: string
  value: (e: RankEntry) => string
}[] = [
  {
    id: 'gainers',
    family: 'price',
    label: '漲幅',
    extra: '成交量',
    value: (e) => `${formatCompact(e.volume)}`,
  },
  {
    id: 'losers',
    family: 'price',
    label: '跌幅',
    extra: '成交量',
    value: (e) => `${formatCompact(e.volume)}`,
  },
  {
    id: 'volume',
    family: 'price',
    label: '成交量',
    extra: '成交量',
    value: (e) => `${formatCompact(e.volume)}`,
  },
  {
    id: 'turnover',
    family: 'price',
    label: '成交值',
    extra: '成交值',
    value: (e) => formatCompact(e.turnover),
  },
  {
    id: 'amplitude',
    family: 'price',
    label: '振幅',
    extra: '振幅',
    value: (e) => formatMagnitude(e.amplitude),
  },
  {
    id: 'foreign',
    family: 'institution',
    label: '外資',
    extra: '買超張',
    value: (e) => formatCompact(e.netBuy),
  },
  {
    id: 'trust',
    family: 'institution',
    label: '投信',
    extra: '買超張',
    value: (e) => formatCompact(e.netBuy),
  },
  {
    id: 'dealer',
    family: 'institution',
    label: '自營商',
    extra: '買超張',
    value: (e) => formatCompact(e.netBuy),
  },
]
const MARKETS = [
  { id: 'tse', label: '上市' },
  { id: 'otc', label: '上櫃' },
] as const

const FAMILIES = [
  { id: 'price', label: '價量' },
  { id: 'institution', label: '法人' },
] as const

const ui = useUi()
const kind = computed(() => KINDS.find((k) => k.id === ui.state.value.rankingKind) ?? KINDS[0]!)
const kinds = computed(() => KINDS.filter((k) => k.family === kind.value.family))
function selectFamily(family: 'price' | 'institution') {
  if (family !== kind.value.family)
    ui.set('rankingKind', KINDS.find((k) => k.family === family)!.id)
}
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
      <span class="mx-1 h-4 w-px shrink-0 bg-border" aria-hidden="true" />
      <button
        v-for="f in FAMILIES"
        :key="f.id"
        type="button"
        :aria-pressed="f.id === kind.family"
        :class="tab(f.id === kind.family)"
        @click="selectFamily(f.id)"
      >
        {{ f.label }}
      </button>
      <span class="flex-1" />
      <CurrentGroupPicker />
    </div>
    <div class="flex h-8 items-start gap-1 px-3">
      <nav class="flex gap-1" aria-label="排行種類">
        <button
          v-for="k in kinds"
          :key="k.id"
          type="button"
          :aria-pressed="k.id === kind.id"
          :class="tab(k.id === kind.id)"
          @click="ui.set('rankingKind', k.id)"
        >
          {{ k.label }}
        </button>
      </nav>
      <span class="flex-1" />
      <span class="flex h-6 items-center text-2xs whitespace-nowrap text-subtle-foreground">{{
        asOf
      }}</span>
    </div>
    <QuoteRows
      v-if="rows.length > 0"
      :rows="rows"
      :extra-label="kind.extra"
      numbered
      @open="emit('open', $event)"
    />
    <ErrorState
      v-else-if="ranking.isError.value"
      title="無法取得排行"
      :detail="describeFailure(ranking.error.value, ranking.dataUpdatedAt.value)"
      @retry="ranking.refetch()"
    />
    <RowsSkeleton v-else />
  </section>
</template>
