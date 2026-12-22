<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'
import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { StockGroup } from '@tickside/core/domain/stock-groups'
import { useMarketPhases } from '@/queries/market-phase'
import { useConceptsOf } from '@/queries/sectors'
import { formatPercent, trendClass } from '@/ui/format'
import Tooltip from '@/ui/tooltip/Tooltip'

import ChipsState from '../chips/ChipsState.vue'

/**
 * 基本〔公司〕: the concepts this stock is in, each a way into its constituents. Yahoo answers at
 * most five, the best today, so a stock in more says so rather than look complete (data-sources
 * §8.2.2). The figures are Yahoo's equal-weighted means of the members, emerging-market stocks
 * included: today's over those that traded, and the change from the close 20 trading days ago.
 */
const props = defineProps<{ instrumentId: InstrumentId }>()
const emit = defineEmits<{ select: [group: StockGroup] }>()

const query = useConceptsOf(() => props.instrumentId)
const concepts = computed(() => query.data.value?.concepts ?? [])
const complete = computed(() => query.data.value?.complete ?? true)

const timeFormat = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
// The answer carries no date: outside the session it is the last trading day's ranking.
const phaseOf = useMarketPhases()
const trading = computed(() => phaseOf.value(props.instrumentId).trading)
const note = computed(() => {
  if (!query.data.value || concepts.value.length === 0) return null
  const which = complete.value ? `共 ${concepts.value.length} 個` : '當天最強 5 個'
  const when = !trading.value
    ? '最近交易日'
    : query.dataUpdatedAt.value
      ? timeFormat.format(query.dataUpdatedAt.value)
      : null
  return [which, when].filter(Boolean).join(' · ')
})

const SCOPE_HINT =
  'Yahoo 只回這檔所屬概念中，依當天漲跌幅最強的 5 個；這檔可能還屬於其他概念，打開概念的成分股頁才看得到完整的組成'
const DAY_HINT =
  '今日：Yahoo 算的有成交成分股漲跌幅的簡單平均（每檔權重相同，不是指數），含興櫃股；打開後 tickside 只算上市、上櫃，用當下的報價重算，所以會有差異'
const MONTH_HINT = '近20日：成分股收盤對 20 個交易日前收盤漲跌幅的簡單平均（含興櫃）'
</script>

<template>
  <section aria-labelledby="fund-concepts">
    <h2
      id="fund-concepts"
      class="flex h-8 items-center justify-between gap-2 px-3 text-2xs font-medium text-muted-foreground"
    >
      <span class="shrink-0">所屬概念</span>
      <Tooltip v-if="note" :text="complete ? undefined : SCOPE_HINT">
        <span class="min-w-0 truncate font-normal text-subtle-foreground">{{ note }}</span>
      </Tooltip>
    </h2>
    <template v-if="concepts.length > 0">
      <div
        class="flex h-6 items-center gap-2 border-t px-3 text-2xs text-subtle-foreground"
        aria-hidden="true"
      >
        <span class="min-w-0 flex-1">概念</span>
        <Tooltip :text="DAY_HINT">
          <span class="w-14 shrink-0 text-right">今日</span>
        </Tooltip>
        <Tooltip :text="MONTH_HINT">
          <span class="w-14 shrink-0 text-right">近20日</span>
        </Tooltip>
        <span class="w-3.5 shrink-0" />
      </div>
      <ul class="divide-y border-y">
        <li v-for="entry in concepts" :key="entry.group.name">
          <Tooltip :text="`打開概念「${entry.group.name}」的成分股`">
            <button
              type="button"
              class="flex h-8 w-full items-center gap-2 px-3 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-offset-[-2px]"
              @click="emit('select', entry.group)"
            >
              <span class="min-w-0 flex-1 truncate text-sm">{{ entry.group.name }}</span>
              <span
                class="w-14 shrink-0 text-right text-xs font-medium"
                :class="trendClass(entry.changeRatio)"
                ><span class="sr-only">今日</span>{{ formatPercent(entry.changeRatio) }}</span
              >
              <span
                class="w-14 shrink-0 text-right text-xs"
                :class="trendClass(entry.monthChangeRatio)"
                ><span class="sr-only">近20日</span
                >{{ formatPercent(entry.monthChangeRatio) }}</span
              >
              <ChevronRight class="size-3.5 shrink-0 text-subtle-foreground" aria-hidden="true" />
            </button>
          </Tooltip>
        </li>
      </ul>
      <p class="px-3 pt-2 pb-3 text-2xs text-subtle-foreground">
        <template v-if="!complete">只列出當天最強的 5 個，這檔可能還屬於其他概念。</template
        >今日與近20日都是成分股的簡單平均（含興櫃），近20日是對 20 個交易日前的收盤。來自 Yahoo
        股市。
      </p>
    </template>
    <ChipsState
      v-else
      :pending="query.isPending.value"
      :error="query.error.value"
      error-title="無法取得所屬概念"
      empty="Yahoo 沒有把這檔列進任何概念"
      :rows="3"
      @retry="query.refetch()"
    />
  </section>
</template>
