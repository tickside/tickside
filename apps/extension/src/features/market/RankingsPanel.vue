<script setup lang="ts">
import { computed, defineAsyncComponent, h, shallowRef, watch } from 'vue'

import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { MARKETS as MARKET_INFO } from '@tickside/core/domain/market'
import type { RankEntry, Ranking, RankingKind, RankingMarket } from '@tickside/core/domain/ranking'
import { useRanking } from '@/queries/rankings'
import { useUi } from '@/stores/ui'
import { cn } from '@/ui/cn'
import { formatCompact, formatMagnitude } from '@/ui/format'

import RowsSkeleton from '@/ui/loading/RowsSkeleton.vue'
import Spinner from '@/ui/loading/Spinner.vue'

import CurrentGroupPicker from '@/features/watchlist/CurrentGroupPicker.vue'
import { describeFailure } from '@/queries/errors'
import ErrorState from '@/ui/loading/ErrorState.vue'

import HistoryFooter from '@/features/instrument-detail/chips/HistoryFooter.vue'
import { CHIPS_MORE } from '@/features/instrument-detail/chips/grid'
import Tooltip from '@/ui/tooltip/Tooltip'

import QuoteRows, { type QuoteRow } from './QuoteRows.vue'
import { RANKING_STEP, rankingFooter } from './ranking-pages'

const emit = defineEmits<{ open: [id: InstrumentId] }>()

// Loaded on the first visit: the features and what judges them come with it.
const ScreenPanel = defineAsyncComponent({
  loader: () => import('./ScreenPanel.vue'),
  loadingComponent: () => h(Spinner, { class: 'py-10' }),
  delay: 100,
})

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
const MARKETS: readonly { id: RankingMarket; label: string; hint?: string }[] = [
  { id: 'tse', label: '上市' },
  { id: 'otc', label: '上櫃' },
  { id: 'all', label: '全部', hint: '上市與上櫃合併排行' },
]

const FAMILIES = [
  { id: 'price', label: '價量' },
  { id: 'institution', label: '法人' },
  { id: 'screen', label: '選股' },
] as const
type Family = (typeof FAMILIES)[number]['id']

const ui = useUi()
const kind = computed(() => KINDS.find((k) => k.id === ui.state.value.rankingKind) ?? KINDS[0]!)
/** 選股 is remembered in the same place as the ranking, being one more thing to see here. */
const family = computed<Family>(() =>
  ui.state.value.rankingKind === 'screen' ? 'screen' : kind.value.family,
)
const kinds = computed(() => KINDS.filter((k) => k.family === kind.value.family))
function selectFamily(next: Family) {
  if (next === family.value) return
  ui.set('rankingKind', KINDS.find((k) => k.family === next)?.id ?? next)
}
// Shared with 類股, which has no combined list and shows 上市 while this one is 全部.
const market = computed<RankingMarket>(() => {
  const stored = ui.state.value.twMarket
  return stored === 'otc' || stored === 'all' ? stored : 'tse'
})

// Each list starts at its first 30 places; 「顯示第 31–60 名」 grows only the list it was pressed on.
const list = computed(() => `${kind.value.id}:${market.value}`)
const grown = shallowRef<{ list: string; count: number } | null>(null)
const count = computed(() => (grown.value?.list === list.value ? grown.value.count : RANKING_STEP))
const ranking = useRanking(
  () => kind.value.id,
  () => market.value,
  count,
  () => family.value !== 'screen',
)
// The places already on screen stay while more load, and when loading them fails.
const held = shallowRef<{ list: string; ranking: Ranking } | null>(null)
watch(
  () => ranking.data.value,
  (data) => {
    if (data) held.value = { list: list.value, ranking: data }
  },
  { immediate: true },
)
const shown = computed(
  () => ranking.data.value ?? (held.value?.list === list.value ? held.value.ranking : undefined),
)
const moreFailed = computed(() => ranking.isError.value && !ranking.data.value)
const footer = computed(() =>
  rankingFooter(
    shown.value ?? { nextOffset: null, total: null },
    !ranking.data.value && ranking.isFetching.value,
    market.value,
  ),
)
function loadMore() {
  grown.value = { list: list.value, count: (shown.value?.entries.length ?? 0) + RANKING_STEP }
}

const rows = computed<QuoteRow[]>(() =>
  (shown.value?.entries ?? []).map((entry) => ({
    ...entry,
    extra: kind.value.value(entry),
    // A combined list says which market each stock trades on.
    note: market.value === 'all' ? MARKET_INFO[venueOf(entry.id)].label : undefined,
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
/** When the list was computed; the word after the time gives way in a 320 px panel. */
const asOf = computed(() => {
  const at = shown.value?.asOf
  if (!at) return null
  return ['foreign', 'trust', 'dealer'].includes(kind.value.id)
    ? {
        time: dateFormat.format(at),
        suffix: '資料',
        hint: `${dateFormat.format(at)} 收盤後的法人資料`,
      }
    : { time: timeFormat.format(at), suffix: '排行', hint: `${timeFormat.format(at)} 的排行` }
})

const tab = (active: boolean) =>
  cn(
    // Six choices plus the group picker in one row; at 320 px they tighten a little.
    'h-6 shrink-0 rounded-md px-1.5 text-xs transition-colors @[21rem]:px-2',
    active
      ? 'bg-accent font-medium text-foreground'
      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
  )
</script>

<template>
  <section aria-label="排行" class="@container">
    <div class="flex h-10 items-center gap-0.5 px-3 @[21rem]:gap-1">
      <Tooltip v-for="m in MARKETS" :key="m.id" :text="m.hint">
        <button
          type="button"
          :aria-pressed="m.id === market"
          :class="tab(m.id === market)"
          @click="ui.set('twMarket', m.id)"
        >
          {{ m.label }}
        </button>
      </Tooltip>
      <span class="mx-0.5 h-4 w-px shrink-0 bg-border" aria-hidden="true" />
      <button
        v-for="f in FAMILIES"
        :key="f.id"
        type="button"
        :aria-pressed="f.id === family"
        :class="tab(f.id === family)"
        @click="selectFamily(f.id)"
      >
        {{ f.label }}
      </button>
      <span class="flex-1" />
      <!-- Six choices leave room for the prefix only from the popup's width on. -->
      <CurrentGroupPicker label-class="hidden @[25rem]:inline" />
    </div>
    <ScreenPanel v-if="family === 'screen'" :market="market" @open="emit('open', $event)" />
    <template v-else>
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
        <Tooltip v-if="asOf" :text="asOf.hint">
          <span
            class="flex h-6 shrink-0 items-center text-2xs whitespace-nowrap text-subtle-foreground"
            >{{ asOf.time }}<span class="ml-1 hidden @[21rem]:inline">{{ asOf.suffix }}</span></span
          >
        </Tooltip>
      </div>
      <template v-if="rows.length > 0">
        <QuoteRows :rows="rows" :extra-label="kind.extra" numbered @open="emit('open', $event)" />
        <button v-if="moreFailed" type="button" :class="CHIPS_MORE" @click="ranking.refetch()">
          無法取得更多名次（{{ describeFailure(ranking.error.value) }}）· 重試
        </button>
        <HistoryFooter
          v-else
          :state="footer.state"
          :status="footer.status"
          :load-label="footer.loadLabel"
          @load="loadMore"
        />
      </template>
      <ErrorState
        v-else-if="ranking.isError.value"
        title="無法取得排行"
        :detail="describeFailure(ranking.error.value, ranking.dataUpdatedAt.value)"
        @retry="ranking.refetch()"
      />
      <RowsSkeleton v-else numbered :extra-label="kind.extra" />
    </template>
  </section>
</template>
