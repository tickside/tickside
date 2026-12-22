<script setup lang="ts">
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { describeFailure } from '@/queries/errors'
import { SNAPSHOT_PAGE, useTradeSnapshots } from '@/queries/trade-detail'
import { cn } from '@/ui/cn'
import Tooltip from '@/ui/tooltip/Tooltip'

import ChipsState from './chips/ChipsState.vue'
import { formatCount } from './chips/chips-format'
import { CHIPS_MORE } from './chips/grid'
import { otherDay, snapshotRows, type PriceContext } from './trade-detail-format'

/**
 * 明細 (upper zone): Yahoo's time and sales, which is one row per 5 seconds that had trades, not
 * each trade, and says nothing of the side (data-sources §15). The newest page polls while the
 * market trades; older pages load when asked, back to the day's first row. New rows go on top;
 * the browser's scroll anchoring keeps a reader who scrolled down on the rows they were reading.
 */
const props = defineProps<{
  instrumentId: InstrumentId
  quote?: PriceContext
  expanded: boolean
}>()

const { latest, run, older, loadOlder } = useTradeSnapshots(() => props.instrumentId)
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })

const rows = computed(() => snapshotRows(run.value?.rows ?? [], props.instrumentId, props.quote))
const hasRows = computed(() => rows.value.length > 0)
const day = computed(() => otherDay(run.value?.rows[0]?.time, now.value))
const count = computed(() => {
  const current = run.value
  return current ? `${formatCount(current.rows.length)}／${formatCount(current.total)} 列` : ''
})

const GRID =
  'grid grid-cols-[minmax(0,1fr)_minmax(0,4.5rem)_minmax(0,3.5rem)_minmax(0,3.5rem)] items-center gap-x-2 px-3 whitespace-nowrap'
const HINT =
  'Yahoo 每 5 秒彙總一列：成交是 Yahoo 給那 5 秒的一個代表價，同 5 秒裡的其他成交價看不到；量是那 5 秒的合計（張）；漲跌對當天的參考價。不是逐筆，也不分內外盤，各價位的量請看「分價」。'
const DAY_HINT = '畫面上是最近一個交易日的明細；今天開盤後換成今天的'
const heading =
  'flex h-8 items-center justify-between gap-2 px-3 text-2xs font-medium text-muted-foreground'
</script>

<template>
  <section aria-labelledby="detail-trades">
    <h2 id="detail-trades" :class="expanded ? heading : 'sr-only'">
      成交明細
      <span v-if="expanded && run" class="truncate font-normal text-subtle-foreground">
        每 5 秒一列，不是逐筆 · {{ day ? '' : '今天 ' }}{{ formatCount(run.total) }} 列
      </span>
    </h2>

    <template v-if="run && hasRows">
      <div role="table" :aria-label="`${day ? `${day} 的` : ''}成交明細，${HINT}`" class="text-xs">
        <!-- The day stays in view with the column heads: scrolled down, nothing else says it. -->
        <div role="rowgroup" class="sticky top-0 z-10 bg-background">
          <Tooltip v-if="day" :text="DAY_HINT">
            <p
              aria-hidden="true"
              class="flex h-6 items-center px-3 text-2xs text-subtle-foreground"
            >
              {{ day }} 的成交明細
            </p>
          </Tooltip>
          <Tooltip :text="HINT">
            <div role="row" :class="GRID" class="h-6 text-2xs text-subtle-foreground">
              <span role="columnheader">每 5 秒一列</span>
              <span role="columnheader" class="text-right">成交</span>
              <span role="columnheader" class="text-right">漲跌</span>
              <span role="columnheader" class="text-right">量（張）</span>
            </div>
          </Tooltip>
        </div>
        <div v-for="row in rows" :key="row.key" role="row" :class="GRID" class="h-5">
          <Tooltip :text="row.timeHint">
            <span role="cell" class="text-muted-foreground">
              {{ row.time }}
            </span>
          </Tooltip>
          <span role="cell" class="text-right">
            <Tooltip
              :text="row.limit === 'up' ? '漲停價' : row.limit === 'down' ? '跌停價' : undefined"
            >
              <span
                :class="
                  cn(
                    row.priceTone,
                    row.limit === 'up' &&
                      '-mr-1 rounded-sm bg-limit-up px-1 text-limit-up-foreground',
                    row.limit === 'down' &&
                      '-mr-1 rounded-sm bg-limit-down px-1 text-limit-down-foreground',
                  )
                "
              >
                {{ row.price }}
              </span>
            </Tooltip>
          </span>
          <span role="cell" class="text-right" :class="row.priceTone">{{ row.change }}</span>
          <span role="cell" class="text-right">{{ row.volume }}</span>
        </div>
      </div>

      <button
        v-if="!run.complete && !older.loading"
        type="button"
        :class="CHIPS_MORE"
        @click="loadOlder"
      >
        {{
          older.error
            ? `無法取得更早的明細（${describeFailure(older.error)}）· 重試`
            : `載入更早 ${SNAPSHOT_PAGE} 列 · 已載入 ${count}`
        }}
      </button>
      <p
        v-else
        class="flex min-h-7 items-center justify-center px-3 py-1 text-center text-2xs text-subtle-foreground"
        aria-live="polite"
      >
        {{ older.loading ? '載入中…' : `已到${day ?? '今天'}的第一列 · 共 ${count}` }}
      </p>
    </template>

    <Tooltip v-if="day && !hasRows" :text="DAY_HINT">
      <p class="flex h-6 items-center px-3 text-2xs text-subtle-foreground">{{ day }} 的成交明細</p>
    </Tooltip>
    <ChipsState
      v-if="!hasRows"
      :pending="latest.isPending.value"
      :error="latest.error.value"
      error-title="無法取得成交明細"
      :empty="day ? '這天沒有成交明細' : '今天還沒有成交'"
      :rows="8"
      class="pt-2"
      @retry="latest.refetch()"
    />
  </section>
</template>
