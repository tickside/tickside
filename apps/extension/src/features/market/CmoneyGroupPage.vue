<script setup lang="ts">
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed } from 'vue'

import { groupBreadth } from '@tickside/core/compute/group-breadth'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'
import { useMarketCalendars } from '@/queries/calendars'
import { CmoneyAccessError, useCmoneyGroups, useCmoneyMembers } from '@/queries/cmoney-groups'
import { describeFailure } from '@/queries/errors'
import { useQuotes } from '@/queries/quotes'
import { CONSTITUENT_POLL_MS } from '@/queries/sectors'
import { formatPercent, trendClass } from '@/ui/format'
import ErrorState from '@/ui/loading/ErrorState.vue'
import RowsSkeleton from '@/ui/loading/RowsSkeleton.vue'
import PageHeader from '@/ui/page/PageHeader.vue'

import CurrentGroupPicker from '@/features/watchlist/CurrentGroupPicker.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import CmoneyAccessGate from './CmoneyAccessGate.vue'
import GroupBreadthStrip from './GroupBreadthStrip.vue'
import { MEAN_HINT } from './group-summary'
import { constituentRows, unquotedMembersNote } from './group-view'
import QuoteRows from './QuoteRows.vue'
import { CMONEY_KINDS, cmoneyDateLabel } from './rank-view'

/**
 * One CMoney group: the members (codes only at CMoney, matched to listed and OTC stocks through
 * the securities directory) with live quotes, their equal-weighted mean and breadth, and
 * CMoney's own index for the group as a separate, dated post-close line. Codes the directory
 * does not know are named at the end rather than dropped silently.
 */
const props = defineProps<{ id: string; name: string }>()
const emit = defineEmits<{ back: []; open: [id: InstrumentId] }>()

const { query, access } = useCmoneyGroups()
const needsAccess = computed(
  () =>
    (access.known.value && !access.granted.value) || query.error.value instanceof CmoneyAccessError,
)
const group = computed(() => query.data.value?.groups.find((g) => g.id === props.id))
const { members, directory } = useCmoneyMembers(() => group.value?.codes)
const ids = computed(() => members.value?.ids ?? [])
// As slow as the other constituent pages: a group may have ~170 members.
const quotes = useQuotes(ids, { pollMs: CONSTITUENT_POLL_MS })
const quoteList = computed(() =>
  ids.value.flatMap((id): Quote[] => {
    const quote = quotes.data.value[id]
    return quote ? [quote] : []
  }),
)
const rows = computed(() => constituentRows(quoteList.value, true))
const breadth = computed(() => (quoteList.value.length ? groupBreadth(quoteList.value) : null))

const kindLabel = computed(
  () => CMONEY_KINDS.find((k) => k.id === group.value?.kind)?.label ?? '族群',
)
const calendars = useMarketCalendars()
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const dated = computed(() =>
  query.data.value ? cmoneyDateLabel(query.data.value.date, now.value, calendars.value.tse) : null,
)
const INDEX_HINT =
  'CMoney 自編的族群指數，推測依市值加權（大型股的影響大），不是上方成分股的簡單平均；盤中是前一個交易日收盤的值，收盤後才換成當天。週、月的區間 CMoney 沒有說明'
const indexFigures = computed(() => {
  const change = group.value?.change
  if (!change) return []
  return [
    { label: '日', value: change.day },
    { label: '週', value: change.week },
    { label: '月', value: change.month },
  ]
})
/**
 * Members the quotes left out (a row of the batch that could not be read, ADR 0022, or one Yahoo
 * did not answer): not listed, and not in the counts above, so the page says so.
 */
const unquotedNote = computed(() =>
  quotes.isLoading.value || quoteList.value.length === 0
    ? null
    : unquotedMembersNote(ids.value.filter((id) => !quotes.data.value[id])),
)
const unknownNote = computed(() => {
  const unknown = members.value?.unknown ?? []
  if (unknown.length === 0) return null
  const shown = unknown.slice(0, 8).join('、')
  const more = unknown.length > 8 ? ` 等 ${unknown.length} 個` : ''
  const gaps = members.value?.missingExchanges ?? []
  if (gaps.length > 0) {
    const lists = gaps.map((g) => (g === 'twse' ? '證交所' : '櫃買')).join('與')
    return `這次沒有取得${lists}的證券清單，另有 ${unknown.length} 個代號對不到市場，沒有列出（稍後會再試）：${shown}${more}`
  }
  return `另有 ${unknown.length} 個代號不在 tickside 的上市櫃清單，沒有列出（可能是興櫃或已下市）：${shown}${more}`
})
</script>

<template>
  <article>
    <PageHeader :title="group?.name ?? name" @back="emit('back')">
      <template #subtitle>
        CMoney {{ kindLabel }}{{ group ? ` · ${group.codes.length} 檔` : '' }}
      </template>
      <Tooltip v-if="breadth" :text="MEAN_HINT">
        <div class="shrink-0 text-right">
          <div class="text-xl font-semibold" :class="trendClass(breadth.meanChange)">
            {{ formatPercent(breadth.meanChange) }}
          </div>
          <div class="text-2xs text-subtle-foreground">簡單平均 · 非指數</div>
        </div>
      </Tooltip>
    </PageHeader>

    <CmoneyAccessGate v-if="needsAccess" />
    <template v-else-if="group">
      <Tooltip v-if="indexFigures.length" :text="INDEX_HINT">
        <section
          aria-label="CMoney 族群指數"
          class="flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-0.5 border-t px-3 py-1 text-2xs"
        >
          <span class="text-subtle-foreground">
            <span class="font-medium text-muted-foreground">族群指數</span> ·
            <span :class="dated?.behind ? 'text-foreground' : undefined">{{ dated?.text }}</span>
            <template v-if="dated?.behind"> · {{ dated.behind }}</template>
          </span>
          <span class="flex items-baseline gap-2.5">
            <span v-for="figure in indexFigures" :key="figure.label">
              <span class="text-subtle-foreground">{{ figure.label }}</span>
              <span
                class="ml-1 text-xs"
                :class="figure.value === null ? 'text-subtle-foreground' : trendClass(figure.value)"
                >{{ formatPercent(figure.value) }}</span
              >
            </span>
          </span>
        </section>
      </Tooltip>
      <GroupBreadthStrip
        v-if="breadth"
        :class="indexFigures.length ? undefined : 'border-t'"
        :breadth="breadth"
        :total="ids.length"
      />
      <div class="flex h-9 items-center px-3">
        <span class="text-2xs font-medium text-muted-foreground">成分股</span>
        <span class="flex-1" />
        <CurrentGroupPicker />
      </div>
      <QuoteRows
        v-if="rows.length > 0"
        :rows="rows"
        extra-label="成交張"
        @open="emit('open', $event)"
      />
      <ErrorState
        v-else-if="directory.isError.value && members === null"
        title="無法對應成分股"
        :detail="describeFailure(directory.error.value)"
        @retry="directory.refetch()"
      />
      <ErrorState
        v-else-if="quotes.errors.value.tw && ids.length > 0"
        title="無法取得成分股的報價"
        :detail="describeFailure(quotes.errors.value.tw)"
        @retry="quotes.refetch()"
      />
      <p
        v-else-if="members && ids.length === 0"
        class="px-3 py-6 text-center text-xs text-muted-foreground"
      >
        這個族群的成分都不在上市櫃清單裡
      </p>
      <RowsSkeleton v-else extra-label="成交張" />
      <p v-if="unquotedNote" class="px-3 pt-2 text-2xs text-subtle-foreground">
        {{ unquotedNote }}
      </p>
      <p v-if="unknownNote" class="px-3 pt-2 pb-3 text-2xs text-subtle-foreground">
        {{ unknownNote }}
      </p>
    </template>
    <ErrorState
      v-else-if="query.isError.value"
      title="無法取得 CMoney 的族群"
      :detail="describeFailure(query.error.value)"
      @retry="query.refetch()"
    />
    <p
      v-else-if="query.data.value"
      class="border-t px-3 py-6 text-center text-xs text-muted-foreground"
    >
      CMoney 已經沒有這個族群
    </p>
    <RowsSkeleton v-else extra-label="成交張" />
  </article>
</template>
