<script setup lang="ts">
import { ListFilter, TriangleAlert, X } from '@lucide/vue'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed } from 'vue'

import { useMarketCalendars } from '@/queries/calendars'
import { CmoneyAccessError, useCmoneyGroups, type CmoneyGroupKind } from '@/queries/cmoney-groups'
import { describeFailure } from '@/queries/errors'
import { useUi } from '@/stores/ui'
import { cn } from '@/ui/cn'
import ErrorState from '@/ui/loading/ErrorState.vue'
import Skeleton from '@/ui/loading/Skeleton.vue'
import { usePageState } from '@/ui/page/page-memory'
import Tooltip from '@/ui/tooltip/Tooltip'

import CmoneyAccessGate from './CmoneyAccessGate.vue'
import GroupNameGrid from './GroupNameGrid.vue'
import GroupRankList, { type RankColumn } from './GroupRankList.vue'
import {
  CMONEY_COLUMNS,
  CMONEY_DEFAULT_SORT,
  CMONEY_KINDS,
  cmoneyDateLabel,
  cmoneyItems,
  cmoneyKindOf,
  compareNames,
  industryName,
  matchesName,
  rankItems,
  rankSortOf,
  NAME_COLUMN,
  type RankSort,
} from './rank-view'

/**
 * 類股〔族群〕: CMoney's groups (data-sources §18), behind the optional www.cmoney.tw permission.
 * Concepts and industries are ranked by CMoney's own group index, a post-close figure dated on
 * screen; business groups have no index and are listed by name. One ~1 MB page a day, kept on
 * this computer (`queries/cmoney-groups.ts`).
 */
const emit = defineEmits<{ select: [group: { id: string; name: string }] }>()

const { query, access } = useCmoneyGroups()
const needsAccess = computed(
  () =>
    (access.known.value && !access.granted.value) || query.error.value instanceof CmoneyAccessError,
)

const ui = useUi()
const kind = computed(() => cmoneyKindOf(ui.state.value.cmoneyKind))
const chooseKind = (id: CmoneyGroupKind) => ui.set('cmoneyKind', id)
const sort = computed(() =>
  rankSortOf(ui.state.value.cmoneyRankSort, CMONEY_COLUMNS, CMONEY_DEFAULT_SORT),
)
const setSort = (next: RankSort) => ui.set('cmoneyRankSort', next)

const filter = usePageState('filter:cmoney', '')
const filtering = computed(() => filter.value.trim() !== '')
const items = computed(() => cmoneyItems(query.data.value?.groups ?? [], kind.value))
const noun = computed(() =>
  kind.value === 'industry' ? '細產業' : kind.value === 'concept' ? '概念' : '集團',
)

const isIndustry = computed(() => kind.value === 'industry')
// Industries are shown, and so sorted by name, without their place in the chain (`IC-設計`);
// the filter still matches the whole name (`電子上游`).
const rankable = computed(() =>
  isIndustry.value
    ? items.value.map((item) => ({ ...item, name: industryName(item.name).main }))
    : items.value,
)
const rows = computed(() =>
  rankItems(
    rankable.value,
    sort.value,
    sort.value.column === NAME_COLUMN ? 'day' : sort.value.column,
  ).filter((row) => matchesName(row.item.group.name, filter.value)),
)
const names = computed(() =>
  items.value
    .filter((item) => matchesName(item.name, filter.value))
    .toSorted((a, b) => compareNames(a.name, b.name))
    .map((item) => ({ key: item.key, name: item.name })),
)
const byKey = computed(() => new Map(items.value.map((item) => [item.key, item.group])))
const select = (key: string) => {
  const group = byKey.value.get(key)
  if (group) emit('select', { id: group.id, name: group.name })
}

function onFilterKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && filter.value !== '') {
    event.preventDefault()
    filter.value = ''
  } else if (event.key === 'Enter' && !event.isComposing && filtering.value) {
    const first = kind.value === 'conglomerate' ? names.value[0]?.key : rows.value[0]?.item.key
    if (first) select(first)
  }
}

// Narrow panels keep 日 and the sorted column (月 unless 週 is sorted), as the watchlist gives
// way below 22rem.
const columns = computed<RankColumn[]>(() => [
  { id: 'day', label: '日', hint: '日：CMoney 族群指數這一天的漲跌幅' },
  {
    id: 'week',
    label: '週',
    hint: '週：CMoney 族群指數一週的漲跌幅（區間 CMoney 沒有說明）',
    narrow: sort.value.column !== 'week',
  },
  {
    id: 'month',
    label: '月',
    hint: '月：CMoney 族群指數一個月的漲跌幅（區間 CMoney 沒有說明）',
    narrow: sort.value.column === 'week',
  },
])

const tagOf = (key: string) => {
  const group = byKey.value.get(key)
  return isIndustry.value && group ? industryName(group.name).chain : ''
}
const titleOf = (key: string) => byKey.value.get(key)?.name ?? key

const calendars = useMarketCalendars()
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const dated = computed(() =>
  query.data.value ? cmoneyDateLabel(query.data.value.date, now.value, calendars.value.tse) : null,
)
const DATE_HINT =
  'CMoney 沒有寫資料日期，tickside 用這些數字隱含的加權指數漲跌比對加權的日 K 推出來。盤中是前一個交易日收盤的值，收盤後某個時刻才換成當天；還沒換時 tickside 每 30 分鐘再查一次'
const UNDATED_HINT =
  'CMoney 沒有寫資料日期，tickside 也沒能用加權的日 K 對出是哪一天，所以可能是前一個交易日的數字'
const METHOD_HINT =
  '族群指數：CMoney 自編的指數，推測依市值加權（大型股的影響大），不是成分股的簡單平均，和「概念」的數字口徑不同'
const RANK_HINT = '名次：依目前排序的欄位由強到弱；依名稱排序時是日漲跌的名次'
const MISSING_HINT = 'CMoney 沒有這個族群的指數'

const segment = (active: boolean) =>
  cn(
    'h-6 shrink-0 rounded-md px-2 text-xs transition-colors',
    active
      ? 'bg-accent font-medium text-foreground'
      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
  )
</script>

<template>
  <div class="@container">
    <CmoneyAccessGate v-if="needsAccess" />
    <div v-else-if="!access.known.value" class="h-24" />
    <template v-else>
      <nav class="flex h-9 items-center gap-1 border-t px-3" aria-label="CMoney 族群的分類">
        <Tooltip v-for="k in CMONEY_KINDS" :key="k.id" :text="k.hint">
          <button
            type="button"
            :aria-pressed="k.id === kind"
            :class="segment(k.id === kind)"
            @click="chooseKind(k.id)"
          >
            {{ k.label }}
          </button>
        </Tooltip>
      </nav>
      <div class="px-3 pb-2">
        <label
          class="flex h-8 items-center gap-2 rounded-md border border-transparent bg-surface-sunken px-2.5 transition-colors focus-within:border-ring focus-within:bg-surface"
        >
          <ListFilter class="size-3.5 shrink-0 text-subtle-foreground" aria-hidden="true" />
          <input
            v-model="filter"
            type="text"
            :placeholder="items.length ? `篩選 ${items.length} 個${noun}` : `篩選${noun}`"
            :aria-label="`篩選${noun}`"
            class="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-subtle-foreground"
            @keydown="onFilterKey"
          />
          <Tooltip v-if="filter" text="清除篩選（Esc）">
            <button
              type="button"
              aria-label="清除篩選"
              class="text-muted-foreground hover:text-foreground"
              @click="filter = ''"
            >
              <X class="size-3.5" />
            </button>
          </Tooltip>
        </label>
      </div>

      <template v-if="query.data.value">
        <GroupNameGrid
          v-if="kind === 'conglomerate'"
          :groups="names"
          :total="items.length"
          noun="集團"
          :filter="filter"
          :count-of="(key) => byKey.get(key)?.codes.length ?? 0"
          @select="select"
        >
          <template #aside>
            <Tooltip text="CMoney 的集團沒有族群指數；打開一組看成分股的即時漲跌">
              <span class="ml-auto min-w-0 truncate font-normal text-subtle-foreground"
                >沒有族群指數</span
              >
            </Tooltip>
          </template>
        </GroupNameGrid>
        <section v-else aria-labelledby="cmoney-ranking">
          <h2
            id="cmoney-ranking"
            class="flex h-7 items-center justify-between gap-2 px-3 text-2xs font-medium text-muted-foreground"
          >
            <span class="shrink-0">
              <template v-if="filtering">符合的{{ noun }} {{ rows.length }} 個</template>
              <template v-else>強弱排行 · {{ items.length }} 個</template>
            </span>
            <Tooltip
              v-if="dated"
              :text="`${METHOD_HINT}。${query.data.value.date ? DATE_HINT : UNDATED_HINT}`"
            >
              <span class="min-w-0 truncate font-normal text-subtle-foreground">
                <span>族群指數 · </span>
                <span
                  :class="dated.behind || !query.data.value.date ? 'text-foreground' : undefined"
                  >{{ dated.text }}</span
                >
                <template v-if="dated.behind"> · {{ dated.behind }}</template>
              </span>
            </Tooltip>
          </h2>
          <GroupRankList
            v-if="rows.length > 0"
            :label="`CMoney ${noun}強弱排行`"
            :name-label="noun"
            :columns="columns"
            :rows="rows"
            :sort="sort"
            bar-from="32rem"
            :rank-hint="RANK_HINT"
            :missing-hint="MISSING_HINT"
            :tag-of="isIndustry ? tagOf : undefined"
            :title-of="titleOf"
            @sort="setSort"
            @select="select"
          />
          <p v-else class="border-t px-3 py-6 text-center text-xs text-muted-foreground">
            <template v-if="filtering">沒有名稱含「{{ filter.trim() }}」的{{ noun }}</template>
            <template v-else>CMoney 這次沒有列出{{ noun }}</template>
          </p>
        </section>

        <p
          v-if="query.data.value.refreshFailure || query.isError.value"
          class="flex items-center gap-1.5 px-3 pt-2 text-2xs text-foreground"
        >
          <TriangleAlert class="size-3 shrink-0 text-warning" aria-hidden="true" />
          <span class="min-w-0 flex-1"
            >無法更新：{{ query.data.value.refreshFailure ?? describeFailure(query.error.value) }} ·
            {{
              query.data.value.date ? `顯示的是 ${dated?.text} 的數字` : '顯示的是上次存下的數字'
            }}</span
          >
          <button
            type="button"
            class="h-6 shrink-0 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            @click="query.refetch()"
          >
            重試
          </button>
        </p>
        <p class="px-3 pt-2 pb-3 text-2xs text-subtle-foreground">
          <template v-if="kind !== 'conglomerate'"
            >日、週、月是 CMoney
            自編族群指數的漲跌（推測依市值加權，大型股的影響大），不是成分股的簡單平均，和「概念」的數字口徑不同；週、月的區間
            CMoney 沒有說明。盤中是前一個交易日收盤的值，收盤後才換成當天。</template
          >
          <template v-else>集團沒有族群指數；打開一組看成分股的即時漲跌。</template>
          來自 CMoney 股市爆料同學會。
        </p>
      </template>
      <ErrorState
        v-else-if="query.isError.value"
        class="border-t"
        title="無法取得 CMoney 的族群"
        :detail="describeFailure(query.error.value)"
        @retry="query.refetch()"
      />
      <div v-else role="status" aria-label="載入中">
        <div class="flex h-7 items-center justify-between gap-2 px-3">
          <Skeleton class="h-3 w-24" />
          <Skeleton class="h-3 w-28" />
        </div>
        <ul class="divide-y border-y" aria-hidden="true">
          <li v-for="n in 8" :key="n" class="flex h-8 items-center gap-2 px-3">
            <span class="w-5 shrink-0" />
            <Skeleton class="h-3.5 w-24" />
            <span class="flex-1" />
            <Skeleton class="h-3 w-10" />
            <Skeleton class="ml-4 h-3 w-10" />
            <span class="w-3.5 shrink-0" />
          </li>
        </ul>
        <p class="px-3 pt-2 text-2xs text-subtle-foreground">
          第一次載入約 1 MB，要幾秒（之後存在這台電腦，一天更新一次）
        </p>
      </div>
    </template>
  </div>
</template>
