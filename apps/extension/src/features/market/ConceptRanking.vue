<script setup lang="ts">
import { LoaderCircle, TriangleAlert } from '@lucide/vue'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed } from 'vue'

import type { StockGroup } from '@tickside/core/domain/stock-groups'
import { useMarketCalendars } from '@/queries/calendars'
import { useConceptRanking } from '@/queries/concept-ranking'
import { tradingFiguresLive } from '@/queries/session-dates'
import { describeFailure } from '@/queries/errors'
import { useTopConcepts } from '@/queries/sectors'
import { useUi } from '@/stores/ui'
import ErrorState from '@/ui/loading/ErrorState.vue'
import Skeleton from '@/ui/loading/Skeleton.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import GroupRankList, { type RankColumn } from './GroupRankList.vue'
import {
  CONCEPT_COLUMNS,
  CONCEPT_DEFAULT_SORT,
  conceptRows,
  rankingStamp,
  rankSortOf,
  type ConceptItem,
  type RankSort,
} from './rank-view'

/**
 * 類股〔概念〕's ranking of all 101 concepts by the members' equal-weighted change, today and over
 * 20 trading days (data-sources §8.2.2). A round is 41 Yahoo requests and about 15 s, so the
 * last ranking shows at once with its time, and on a first visit Yahoo's five best (one small
 * request) stand in while the rest loads. A concept missing from the answer is listed last and
 * said to be missing, not drawn as unchanged.
 */
const props = defineProps<{ filter: string; names: readonly StockGroup[] }>()
const emit = defineEmits<{ select: [group: StockGroup] }>()

const ranking = useConceptRanking()
const top = useTopConcepts(() => !ranking.data.value)

const ui = useUi()
const sort = computed(() =>
  rankSortOf(ui.state.value.conceptRankSort, CONCEPT_COLUMNS, CONCEPT_DEFAULT_SORT),
)
const setSort = (next: RankSort) => ui.set('conceptRankSort', next)

const view = computed(() =>
  conceptRows({
    names: props.names,
    ranking: ranking.data.value,
    top: top.data.value,
    sort: sort.value,
    filter: props.filter,
  }),
)
const filtering = computed(() => props.filter.trim() !== '')
const byKey = computed(
  () => new Map(view.value.rows.map((row) => [row.item.key, row.item as ConceptItem])),
)
const select = (key: string) => {
  const item = byKey.value.get(key)
  if (item) emit('select', item.group)
}

const calendars = useMarketCalendars()
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const stamp = computed(() =>
  ranking.dataUpdatedAt.value
    ? rankingStamp(ranking.dataUpdatedAt.value, now.value, calendars.value.tse)
    : null,
)
const missing = computed(() => ranking.data.value?.missing ?? [])
const failedWithData = computed(() => ranking.isError.value && ranking.data.value !== undefined)

const METHOD_HINT =
  '簡單平均：Yahoo 股市算的成分股漲跌幅平均，每檔權重相同（不是指數，大型股和小型股一樣重），含興櫃股。盤中約每 3 分鐘更新一次（排出 101 個概念要約 15 秒）'
// Outside the session the day's figure is the last session's, not today's.
const live = computed(() => tradingFiguresLive(now.value, calendars.value.tse))
const columns = computed<RankColumn[]>(() => [
  live.value
    ? {
        id: 'day',
        label: '今日',
        hint: '今日：有成交成分股今天漲跌幅的簡單平均（含興櫃），還沒成交的不算',
      }
    : {
        id: 'day',
        label: '當日',
        hint: '當日：最近一個交易日，有成交成分股漲跌幅的簡單平均（含興櫃）',
      },
  {
    id: 'month',
    label: '近20日',
    hint: '近20日：成分股收盤對 20 個交易日前收盤漲跌幅的簡單平均（含興櫃）',
  },
])
const RANK_HINT = '名次：依目前排序的欄位由強到弱；依名稱排序時是今日的名次'
const MISSING_HINT = '這次沒有取得這個概念的數字，不是漲跌為零'

/** The first row shown, for the filter's Enter. */
defineExpose({ first: computed(() => (view.value.rows[0]?.item as ConceptItem)?.group ?? null) })
</script>

<template>
  <section aria-labelledby="concept-ranking">
    <h2
      id="concept-ranking"
      class="flex h-7 items-center justify-between gap-2 px-3 text-2xs font-medium text-muted-foreground"
    >
      <span class="shrink-0">
        <template v-if="filtering">符合的概念 {{ view.rows.length }} 個</template>
        <template v-else>強弱排行 · {{ names.length }} 個</template>
      </span>
      <Tooltip :text="METHOD_HINT">
        <span class="min-w-0 truncate font-normal text-subtle-foreground">
          簡單平均<template v-if="stamp"> · {{ stamp }}</template
          ><template v-if="ranking.isFetching.value && ranking.data.value"> · 更新中</template>
        </span>
      </Tooltip>
    </h2>

    <template v-if="!ranking.data.value && ranking.isError.value">
      <ErrorState
        class="border-t"
        title="無法排出概念的強弱"
        :detail="describeFailure(ranking.error.value)"
        @retry="ranking.refetch()"
      />
      <slot name="fallback" />
    </template>
    <template v-else>
      <GroupRankList
        v-if="view.rows.length > 0 || view.pending !== null"
        label="概念強弱排行"
        name-label="概念"
        :columns="columns"
        :rows="view.rows"
        :sort="sort"
        bar-from="22rem"
        :rank-hint="RANK_HINT"
        :missing-hint="MISSING_HINT"
        @sort="setSort"
        @select="select"
      />
      <p v-else class="border-t px-3 py-6 text-center text-xs text-muted-foreground">
        沒有名稱含「{{ filter.trim() }}」的概念
      </p>

      <template v-if="view.pending !== null">
        <p
          role="status"
          class="flex min-h-7 items-center gap-1.5 px-3 py-1 text-2xs text-subtle-foreground"
        >
          <LoaderCircle
            class="size-3 shrink-0 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          <span>
            <template v-if="filtering">數字還在載入</template>
            <template v-else-if="view.rows.length > 0"
              >先列出 Yahoo 的今日最強 {{ view.rows.length }} 個；其餘
              {{ view.pending }} 個載入中</template
            >
            <template v-else>{{ view.pending }} 個概念載入中</template>
            ，約 15 秒（受 Yahoo 查詢頻率限制）
          </span>
        </p>
        <ul v-if="!filtering" class="divide-y border-y" aria-hidden="true">
          <li v-for="n in 4" :key="n" class="flex h-8 items-center gap-2 px-3">
            <span class="w-5 shrink-0" />
            <Skeleton class="h-3.5 w-24" />
            <span class="flex-1" />
            <Skeleton class="h-3 w-10" />
            <Skeleton class="ml-4 h-3 w-10" />
            <span class="w-3.5 shrink-0" />
          </li>
        </ul>
      </template>

      <Tooltip
        v-if="missing.length > 0 || failedWithData"
        :text="missing.length > 0 ? missing.join('、') : undefined"
      >
        <p class="flex items-center gap-1.5 px-3 pt-2 text-2xs text-foreground">
          <TriangleAlert class="size-3 shrink-0 text-warning" aria-hidden="true" />
          <span class="min-w-0 flex-1">
            <template v-if="failedWithData"
              >無法更新：{{
                describeFailure(ranking.error.value, ranking.dataUpdatedAt.value)
              }}</template
            >
            <template v-else
              >{{ missing.length }} 個概念這次沒有取得，列在最後；不是漲跌為零</template
            >
          </span>
          <button
            type="button"
            class="h-6 shrink-0 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            @click="ranking.refetch()"
          >
            重試
          </button>
        </p>
      </Tooltip>

      <p class="px-3 pt-2 pb-3 text-2xs text-subtle-foreground">
        今日與近20日都是成分股漲跌幅的簡單平均（每檔權重相同、含興櫃），不是指數；近20日是對 20
        個交易日前的收盤。打開一組後 tickside 只算上市、上櫃，用當下的報價重算。來自 Yahoo 股市。
      </p>
    </template>
  </section>
</template>
