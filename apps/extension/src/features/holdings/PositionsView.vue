<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed } from 'vue'

import { replayPosition } from '@tickside/core/compute/positions'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import { DEFAULT_HOLDINGS_SETTINGS } from '@/domain/holdings'
import { useDividendHistories } from '@/queries/company-history'
import { useKnownNames } from '@/queries/known-names'
import { useQuotes } from '@/queries/quotes'
import { useHoldings } from '@/stores/holdings'
import { useUi } from '@/stores/ui'
import { cn } from '@/ui/cn'
import { formatPercent, formatPrice, formatPriceOf, trendClass } from '@/ui/format'
import Skeleton from '@/ui/loading/Skeleton.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import {
  dayLabel,
  inDayTotal,
  openRows,
  payoutsNeeded,
  portfolioTotals,
  positionRow,
  shortDate,
  type PositionRow,
} from './holdings-view'
import { useMoney } from './use-money'
import { CODE_COLUMN, holdingsSortOf, sortRows, type HoldingsSort } from './holdings-sort'
import SortHeader from './SortHeader.vue'
/**
 * 帳務〔庫存〕(ADR 0020): only "now". The open positions as quote rows, headed by a 合計 row in
 * the same columns (what the whole is up or down, and today's move); what was realized, closed
 * positions included, is 〔已實現〕's. Quotes poll only for open positions and only while this
 * page is shown; payouts are fetched per instrument (12 h fresh, persisted) because every figure
 * here is the one the holding alerts judge, stock dividends and all.
 */
const emit = defineEmits<{ open: [id: InstrumentId] }>()
// Amounts masked in work mode (use-money.ts); same names as holdings-view's formatters.
const { formatMoney, formatSignedMoney, sharesText, shareCount } = useMoney()

const store = useHoldings()
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const today = computed(() => taipeiDate(now.value))
const holdings = computed(() => store.holdings.value ?? [])
const settings = computed(() => store.settings.value ?? DEFAULT_HOLDINGS_SETTINGS)

const needed = computed(() => payoutsNeeded(holdings.value, today.value, false))
const dividends = useDividendHistories(needed, today)
const payouts = dividends.byId

// Open by the trades with whatever payouts are in: a stock dividend only ever adds shares.
const openIds = computed(() =>
  holdings.value
    .filter((holding) => {
      const ledger = replayPosition(holding.trades, {
        payouts: payouts.value.get(holding.id) ?? [],
      })
      return ledger.shares > 0 || ledger.oversold !== null
    })
    .map((holding) => holding.id),
)
const quotes = useQuotes(openIds)
// Names without a quote (before the first answer): the local list is fetched only then.
const known = useKnownNames(() => openIds.value.some((id) => !quotes.data.value[id]?.name))
const nameOf = (id: InstrumentId, code: string) =>
  quotes.data.value[id]?.name ?? known.nameOf(id) ?? code

const rows = computed(() =>
  holdings.value.map((holding) =>
    positionRow(holding, {
      quote: quotes.data.value[holding.id],
      payouts: payouts.value.get(holding.id),
      settings: settings.value,
      today: today.value,
    }),
  ),
)
const totals = computed(() => portfolioTotals(rows.value))

const ui = useUi()
const sort = computed(() => holdingsSortOf(ui.state.value.positionsSort, ['unrealized', 'day']))
const setSort = (next: HoldingsSort | null) => ui.set('positionsSort', next)
/** A row's figure in a sorted column, as the row shows it: `null` where it shows —. */
function sortValue(row: PositionRow, column: string): number | null {
  if (column === 'unrealized') return row.value?.unrealized ?? null
  return row.value && !inDayTotal(row, totals.value.session) ? null : row.day
}
const open = computed(() =>
  sortRows(openRows(rows.value), sort.value, (row) => row.code, sortValue),
)
/**
 * Sorted by the day below 22rem, where its column is hidden: it takes the price's place, so the
 * order shows what it follows (the price is a tap away, on the holding's page).
 */
const dayFirst = computed(() => sort.value?.column === 'day')
const priceColumn = computed(() =>
  dayFirst.value ? 'hidden w-20 @[22rem]/list:block' : 'w-16 @[22rem]/list:w-20',
)
const dayColumn = computed(() => (dayFirst.value ? 'w-16' : 'hidden w-16 @[22rem]/list:block'))

/** A row is still arriving: its payouts, or its first quote. */
const loadingRow = (row: PositionRow) =>
  row.state === 'pending' || (row.state === 'ok' && !row.value && quotes.isLoading.value)
const totalsLoading = computed(() => open.value.some(loadingRow))
const unavailable = computed(() => open.value.filter((row) => row.state === 'unavailable'))
const mismatched = computed(() => open.value.filter((row) => row.state === 'mismatch'))
const unquoted = computed(() =>
  open.value.filter((row) => row.state === 'ok' && !row.value && !quotes.isLoading.value),
)

const dayName = computed(() => dayLabel(totals.value.session, today.value))

/**
 * The 合計 row: over two positions or more (one row would only repeat itself). Its hover says
 * what the sums are and what they leave out, as the rows' hovers do.
 */
// Two or more open positions (one would repeat its row), and some figures to add: with no
// position priced, a row of zeros would read as a real total.
const totalShown = computed(
  () => open.value.length > 1 && (totalsLoading.value || totals.value.priced > 0),
)
const totalTitle = computed(() => {
  const t = totals.value
  const lines = [
    `合計 · 市值 ${formatMoney(t.marketValue)} · 成本 ${formatMoney(t.cost)}（元）`,
    '未實現：市值扣掉預估的賣出手續費與證交稅，再減去成本；和停損停利提醒用的是同一個數字',
    dayName.value === '今日'
      ? '今日：和昨收比，昨天以前持有的股數依昨收，今天的買賣依成交價，扣手續費與稅'
      : `今天不是交易日，這是 ${dayName.value} 那一天的損益`,
  ]
  if (t.dayOther > 0) {
    lines.push(
      `${t.dayOther} 檔的報價日期比${dayName.value}早（例如今天還沒成交、暫停交易），它們那一天的漲跌不算在${dayName.value}的合計`,
    )
  }
  return lines.join('\n')
})

function rowTitle(row: PositionRow, name: string): string {
  const parts = [`${name} ${row.code}`, sharesText(row.ledger.shares)]
  if (row.state === 'mismatch' && row.ledger.oversold) {
    const { date, selling, held } = row.ledger.oversold
    return `${parts.join(' · ')}\n交易紀錄對不上：${shortDate(date, today.value)} 賣出 ${shareCount(selling)} 股，但當時只持有 ${shareCount(held)} 股`
  }
  if (row.state === 'unavailable') return `${parts.join(' · ')}\n除權息資料沒取到，暫時無法計算`
  if (row.ledger.averageCost !== null) parts.push(`均價 ${formatPrice(row.ledger.averageCost)}`)
  if (row.value) {
    parts.push(
      `市值 ${formatMoney(row.value.marketValue)}${row.weight !== null ? `（${(row.weight * 100).toFixed(1)}%）` : ''}`,
      `未實現 ${formatSignedMoney(row.value.unrealized)}（${formatPercent(row.value.return)}）`,
      `${dayLabel(row.session, today.value)} ${formatSignedMoney(row.day)}`,
    )
  }
  return parts.join(' · ')
}

const cell = 'shrink-0 text-right'
const ariaSort = (column: string) =>
  sort.value?.column === column
    ? sort.value.direction === 'asc'
      ? 'ascending'
      : 'descending'
    : undefined
</script>

<template>
  <div>
    <!-- Positions the sums leave out, and why. -->
    <p
      v-if="
        !totalsLoading && (unavailable.length > 0 || mismatched.length > 0 || unquoted.length > 0)
      "
      class="flex items-start gap-1 px-3 pb-1.5 text-2xs text-muted-foreground"
      role="status"
    >
      <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
      <span>
        <template v-if="unavailable.length > 0">
          {{ unavailable.length }} 檔的除權息資料沒取到，暫時無法計算{{
            totalShown ? '，合計未含' : ''
          }}。
          <button
            type="button"
            class="rounded-sm text-foreground underline underline-offset-2"
            @click="dividends.retry()"
          >
            重試
          </button>
        </template>
        <template v-if="mismatched.length > 0">
          {{ mismatched.length }} 檔的交易紀錄對不上（賣出多於持有）{{
            totalShown ? '，合計未含' : ''
          }}。
        </template>
        <template v-if="unquoted.length > 0">{{ unquoted.length }} 檔還沒有報價。</template>
      </span>
    </p>

    <div v-if="open.length > 0" role="table" aria-label="持有中的部位" class="@container/list">
      <div
        role="row"
        class="group/header sticky top-0 z-[1] flex h-6 items-center gap-2 border-y bg-background px-3 text-2xs text-subtle-foreground"
      >
        <div role="columnheader" :aria-sort="ariaSort(CODE_COLUMN)" class="min-w-0 flex-1 truncate">
          <SortHeader :column="CODE_COLUMN" label="名稱" :sort="sort" @sort="setSort" />（金額：元）
        </div>
        <div role="columnheader" :class="cn(cell, priceColumn)">現價／均價</div>
        <div role="columnheader" :aria-sort="ariaSort('unrealized')" :class="cn(cell, 'w-20')">
          <SortHeader
            column="unrealized"
            label="未實現"
            hint="扣預估的賣出手續費與證交稅"
            :sort="sort"
            @sort="setSort"
          />
        </div>
        <div role="columnheader" :aria-sort="ariaSort('day')" :class="cn(cell, dayColumn)">
          <SortHeader column="day" :label="dayName" :sort="sort" @sort="setSort" />
        </div>
        <div role="columnheader" :class="cn(cell, 'hidden w-20 @[30rem]/list:block')">
          市值／權重
        </div>
      </div>
      <ul class="divide-y">
        <!-- 合計, in the rows' columns (a table's total row): the whole's unrealized and day in
             their columns, 600 against the rows' 500; 市值 and 成本 are the denominators, in the
             second line or, from 30rem, 市值 in its column. -->
        <Tooltip v-if="totalShown" :text="totalTitle">
          <li role="row" class="flex h-11 cursor-default items-center gap-2 px-3">
            <div role="rowheader" class="min-w-0 flex-1">
              <div class="text-sm font-medium">合計</div>
              <div class="truncate text-2xs whitespace-nowrap text-subtle-foreground">
                <template v-if="totalsLoading">…</template>
                <template v-else>
                  <span :class="dayFirst ? 'hidden' : '@[22rem]/list:hidden'"
                    ><span :class="trendClass(totals.day)"
                      >{{ dayName }} {{ formatSignedMoney(totals.day) }}</span
                    ><template v-if="totals.dayOther > 0"
                      >（不含 {{ totals.dayOther }} 檔）</template
                    >
                    · 市值 {{ formatMoney(totals.marketValue) }}</span
                  ><span
                    :class="
                      dayFirst
                        ? '@[30rem]/list:hidden'
                        : 'hidden @[22rem]/list:inline @[30rem]/list:hidden'
                    "
                    >市值 {{ formatMoney(totals.marketValue) }} · 成本
                    {{ formatMoney(totals.cost) }}</span
                  ><span class="hidden @[30rem]/list:inline"
                    >成本 {{ formatMoney(totals.cost) }}</span
                  >
                </template>
              </div>
            </div>
            <!-- The price column has no total: an empty cell for assistive technology, shown and
               hidden with the column, so the sums sit under their headers. -->
            <div role="cell" :class="dayFirst ? 'sr-only hidden @[22rem]/list:block' : 'sr-only'" />
            <div role="cell" :class="cn(cell, 'w-20')">
              <Skeleton v-if="totalsLoading" class="ml-auto h-4 w-14" />
              <template v-else>
                <div
                  :class="cn('text-base leading-5 font-semibold', trendClass(totals.unrealized))"
                >
                  {{ formatSignedMoney(totals.unrealized) }}
                </div>
                <div :class="cn('text-2xs', trendClass(totals.return))">
                  {{ formatPercent(totals.return) }}
                </div>
              </template>
            </div>
            <div role="cell" :class="cn(cell, dayColumn)">
              <Skeleton v-if="totalsLoading" class="ml-auto h-3 w-10" />
              <template v-else>
                <div :class="cn('text-sm font-semibold', trendClass(totals.day))">
                  {{ formatSignedMoney(totals.day) }}
                </div>
                <div v-if="totals.dayOther > 0" class="text-2xs text-subtle-foreground">
                  不含 {{ totals.dayOther }} 檔
                </div>
              </template>
            </div>
            <div role="cell" :class="cn(cell, 'hidden w-20 text-xs @[30rem]/list:block')">
              <Skeleton v-if="totalsLoading" class="ml-auto h-3 w-14" />
              <template v-else>{{ formatMoney(totals.marketValue) }}</template>
            </div>
          </li>
        </Tooltip>
        <Tooltip v-for="row in open" :key="row.id" :text="rowTitle(row, nameOf(row.id, row.code))">
          <li
            role="row"
            tabindex="0"
            class="flex h-11 cursor-default items-center gap-2 px-3 transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-offset-[-2px]"
            @click="emit('open', row.id)"
            @keydown.enter.self="emit('open', row.id)"
          >
            <div role="cell" class="min-w-0 flex-1">
              <div class="truncate text-sm font-medium">{{ nameOf(row.id, row.code) }}</div>
              <div
                class="flex items-center gap-1.5 text-2xs whitespace-nowrap text-subtle-foreground"
              >
                <span>{{ row.code }}</span>
                <span class="truncate">{{ sharesText(row.ledger.shares) }}</span>
                <span
                  v-if="row.state === 'unavailable' || row.state === 'mismatch'"
                  class="flex items-center gap-0.5 truncate text-muted-foreground"
                >
                  <TriangleAlert class="size-3 shrink-0 text-warning" aria-hidden="true" />
                  {{ row.state === 'mismatch' ? '紀錄對不上' : '除權息資料沒取到' }}
                </span>
              </div>
            </div>
            <template v-if="loadingRow(row)">
              <div role="cell" :class="cn(cell, priceColumn)">
                <Skeleton class="ml-auto h-4 w-12" />
              </div>
              <div role="cell" :class="cn(cell, 'w-20')"><Skeleton class="ml-auto h-4 w-14" /></div>
              <div role="cell" :class="cn(cell, dayColumn)">
                <Skeleton class="ml-auto h-3 w-10" />
              </div>
              <div role="cell" :class="cn(cell, 'hidden w-20 @[30rem]/list:block')">
                <Skeleton class="ml-auto h-3 w-14" />
              </div>
            </template>
            <template v-else>
              <div role="cell" :class="cn(cell, priceColumn)">
                <div :class="cn('text-base leading-5 font-semibold', trendClass(row.changeRatio))">
                  {{ row.price === null ? '—' : formatPriceOf(row.id, row.price) }}
                </div>
                <div class="text-2xs text-subtle-foreground">
                  {{ row.state === 'ok' ? formatPrice(row.ledger.averageCost) : '—' }}
                </div>
              </div>
              <div role="cell" :class="cn(cell, 'w-20')">
                <div :class="cn('text-sm font-medium', trendClass(row.value?.unrealized))">
                  {{ formatSignedMoney(row.value?.unrealized) }}
                </div>
                <div :class="cn('text-2xs', trendClass(row.value?.return))">
                  {{ formatPercent(row.value?.return) }}
                </div>
              </div>
              <Tooltip
                v-if="row.value && !inDayTotal(row, totals.session)"
                :text="`報價停在 ${dayLabel(row.session, today)}，那一天 ${formatSignedMoney(row.day)}；不算進${dayName}損益`"
              >
                <div role="cell" :class="cn(cell, dayColumn, 'text-xs text-subtle-foreground')">
                  —<span class="sr-only">，報價停在 {{ dayLabel(row.session, today) }}</span>
                </div>
              </Tooltip>
              <div v-else role="cell" :class="cn(cell, dayColumn, 'text-xs', trendClass(row.day))">
                {{ formatSignedMoney(row.day) }}
              </div>
              <div role="cell" :class="cn(cell, 'hidden w-20 @[30rem]/list:block')">
                <div class="text-xs">{{ formatMoney(row.value?.marketValue) }}</div>
                <div class="text-2xs text-subtle-foreground">
                  {{ row.weight === null ? '—' : `${(row.weight * 100).toFixed(1)}%` }}
                </div>
              </div>
            </template>
          </li>
        </Tooltip>
      </ul>
    </div>
    <p v-else class="border-t px-3 py-4 text-xs text-muted-foreground">
      目前沒有持有中的部位。按「記一筆」記下新的買進；賣掉的部位與損益在「已實現」。
    </p>
  </div>
</template>
