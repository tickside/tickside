<script setup lang="ts">
import { ChevronDown, ChevronRight, Plus, Settings, TriangleAlert } from '@lucide/vue'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, ref } from 'vue'

import { replayPosition } from '@tickside/core/compute/positions'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import { DEFAULT_HOLDINGS_SETTINGS } from '@/domain/holdings'
import { useDividendHistories } from '@/queries/company-history'
import { useKnownNames } from '@/queries/known-names'
import { useQuotes } from '@/queries/quotes'
import { useHoldings } from '@/stores/holdings'
import { cn } from '@/ui/cn'
import { formatPercent, formatPrice, formatPriceOf, trendClass } from '@/ui/format'
import Skeleton from '@/ui/loading/Skeleton.vue'

import {
  closedRows,
  dayLabel,
  formatMoney,
  formatSignedMoney,
  inDayTotal,
  openRows,
  payoutsNeeded,
  portfolioTotals,
  positionRow,
  sharesText,
  shortDate,
  type PositionRow,
} from './holdings-view'
/**
 * 庫存 (ADR 0020): the open positions as quote rows, headed by a 合計 row in the same columns
 * (what the whole is up or down, and today's move); the year's account (realized, dividends) and
 * the closed positions folded away at the bottom. Quotes poll only for open positions and only
 * while this section is shown; payouts are fetched per instrument (12 h fresh, persisted) because
 * every figure here is the one the holding alerts judge, stock dividends and all.
 */
const emit = defineEmits<{
  open: [id: InstrumentId]
  record: []
  settings: []
}>()

const store = useHoldings()
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const today = computed(() => taipeiDate(now.value))
const holdings = computed(() => store.holdings.value ?? [])
const settings = computed(() => store.settings.value ?? DEFAULT_HOLDINGS_SETTINGS)

const closedShown = ref(false)
const needed = computed(() => payoutsNeeded(holdings.value, today.value, closedShown.value))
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
// Names without a quote (closed positions, or before the first answer): the local list is
// fetched only then.
const known = useKnownNames(
  () => closedShown.value || openIds.value.some((id) => !quotes.data.value[id]?.name),
)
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
const open = computed(() => openRows(rows.value))
const closed = computed(() => closedRows(rows.value))
const totals = computed(() => portfolioTotals(rows.value, today.value))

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

/**
 * The year's account, under the list with the closed positions: a different time scale from the
 * glance above. Shown whenever there is something in it (a partial sale, a dividend), closed
 * positions or not. Payouts still loading do not show it: every open position is pending then,
 * and the line would appear only to vanish once they arrive with nothing for this year.
 */
const yearShown = computed(() => {
  const t = totals.value
  return closed.value.length > 0 || t.realized !== 0 || t.dividends !== 0 || t.yearMissing > 0
})
const yearTitle = computed(
  () =>
    `${totals.value.year} 年賣出的已實現損益，含持有中部位的賣出與已結清的部位。股利是依除權息資料與持股推算的現金股利，未扣二代健保補充保費與匯費`,
)

function rowTitle(row: PositionRow, name: string): string {
  const parts = [`${name} ${row.code}`, sharesText(row.ledger.shares)]
  if (row.state === 'mismatch' && row.ledger.oversold) {
    const { date, selling, held } = row.ledger.oversold
    return `${parts.join(' · ')}\n交易紀錄對不上：${shortDate(date, today.value)} 賣出 ${selling.toLocaleString('en-US')} 股，但當時只持有 ${held.toLocaleString('en-US')} 股`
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
</script>

<template>
  <div v-if="store.state.value === undefined" class="pt-8" aria-label="載入中" role="status">
    <ul class="divide-y border-t" aria-hidden="true">
      <li v-for="n in 3" :key="n" class="flex h-11 items-center gap-2 px-3">
        <div class="min-w-0 flex-1 space-y-1.5">
          <Skeleton class="h-3.5 w-20" />
          <Skeleton class="h-2.5 w-14" />
        </div>
        <Skeleton class="h-4 w-12" />
        <Skeleton class="h-4 w-16" />
      </li>
    </ul>
  </div>

  <!-- Nothing recorded yet: say what the section does and how to start. -->
  <section
    v-else-if="holdings.length === 0"
    class="border-t px-3 py-6"
    aria-labelledby="holdings-empty"
  >
    <h2 id="holdings-empty" class="text-sm font-medium">還沒有庫存紀錄</h2>
    <p class="mt-1.5 max-w-[34rem] text-xs text-muted-foreground">
      逐筆記下買進與賣出，就會算出平均成本、未實現與已實現損益、推算的股利。已經持有的股票，選「期初部位」輸入股數與每股成本即可，不必補記過去的每一筆。
    </p>
    <div class="mt-3 flex flex-wrap gap-2">
      <button
        type="button"
        class="inline-flex h-8 items-center gap-1 rounded-md border border-input px-3 text-xs hover:bg-accent"
        @click="emit('record')"
      >
        <Plus class="size-3.5" />記一筆交易
      </button>
      <button
        type="button"
        class="inline-flex h-8 items-center gap-1 rounded-md px-3 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
        @click="emit('settings')"
      >
        <Settings class="size-3.5" />手續費設定
      </button>
    </div>
    <p class="mt-3 text-2xs text-subtle-foreground">
      紀錄存在瀏覽器的同步空間：開啟 Chrome 同步時，其他電腦也看得到。只記台股的股票與 ETF。
    </p>
  </section>

  <template v-else>
    <div class="flex h-8 items-center gap-1 pr-1.5 pl-3">
      <h2 class="flex-1 text-2xs font-medium text-muted-foreground">持有 {{ open.length }} 檔</h2>
      <button
        type="button"
        class="inline-flex h-6 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
        @click="emit('record')"
      >
        <Plus class="size-3.5" />記一筆
      </button>
      <button
        type="button"
        aria-label="手續費設定"
        title="手續費設定"
        class="grid size-6 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground"
        @click="emit('settings')"
      >
        <Settings class="size-3.5" />
      </button>
    </div>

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
        class="sticky top-0 z-[1] flex h-6 items-center gap-2 border-y bg-background px-3 text-2xs text-subtle-foreground"
      >
        <div role="columnheader" class="min-w-0 flex-1 truncate">名稱（金額：元）</div>
        <div role="columnheader" :class="cn(cell, 'w-16 @[22rem]/list:w-20')">現價／均價</div>
        <div role="columnheader" :class="cn(cell, 'w-20')" title="扣預估的賣出手續費與證交稅">
          未實現
        </div>
        <div role="columnheader" :class="cn(cell, 'hidden w-16 @[22rem]/list:block')">
          {{ dayName }}
        </div>
        <div role="columnheader" :class="cn(cell, 'hidden w-20 @[30rem]/list:block')">
          市值／權重
        </div>
      </div>
      <ul class="divide-y">
        <!-- 合計, in the rows' columns (a table's total row): the whole's unrealized and day in
             their columns, 600 against the rows' 500; 市值 and 成本 are the denominators, in the
             second line or, from 30rem, 市值 in its column. -->
        <li
          v-if="totalShown"
          role="row"
          class="flex h-11 cursor-default items-center gap-2 px-3"
          :title="totalTitle"
        >
          <div role="rowheader" aria-colspan="2" class="min-w-0 flex-1">
            <div class="text-sm font-medium">合計</div>
            <div class="truncate text-2xs whitespace-nowrap text-subtle-foreground">
              <template v-if="totalsLoading">…</template>
              <template v-else>
                <span class="@[22rem]/list:hidden"
                  ><span :class="trendClass(totals.day)"
                    >{{ dayName }} {{ formatSignedMoney(totals.day) }}</span
                  ><template v-if="totals.dayOther > 0">（不含 {{ totals.dayOther }} 檔）</template>
                  · 市值 {{ formatMoney(totals.marketValue) }}</span
                ><span class="hidden @[22rem]/list:inline @[30rem]/list:hidden"
                  >市值 {{ formatMoney(totals.marketValue) }} · 成本
                  {{ formatMoney(totals.cost) }}</span
                ><span class="hidden @[30rem]/list:inline"
                  >成本 {{ formatMoney(totals.cost) }}</span
                >
              </template>
            </div>
          </div>
          <div role="cell" :class="cn(cell, 'w-20')">
            <Skeleton v-if="totalsLoading" class="ml-auto h-4 w-14" />
            <template v-else>
              <div :class="cn('text-base leading-5 font-semibold', trendClass(totals.unrealized))">
                {{ formatSignedMoney(totals.unrealized) }}
              </div>
              <div :class="cn('text-2xs', trendClass(totals.return))">
                {{ formatPercent(totals.return) }}
              </div>
            </template>
          </div>
          <div role="cell" :class="cn(cell, 'hidden w-16 @[22rem]/list:block')">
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
        <li
          v-for="row in open"
          :key="row.id"
          role="row"
          tabindex="0"
          :title="rowTitle(row, nameOf(row.id, row.code))"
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
            <div role="cell" :class="cn(cell, 'w-16 @[22rem]/list:w-20')">
              <Skeleton class="ml-auto h-4 w-12" />
            </div>
            <div role="cell" :class="cn(cell, 'w-20')"><Skeleton class="ml-auto h-4 w-14" /></div>
            <div role="cell" :class="cn(cell, 'hidden w-16 @[22rem]/list:block')">
              <Skeleton class="ml-auto h-3 w-10" />
            </div>
            <div role="cell" :class="cn(cell, 'hidden w-20 @[30rem]/list:block')">
              <Skeleton class="ml-auto h-3 w-14" />
            </div>
          </template>
          <template v-else>
            <div role="cell" :class="cn(cell, 'w-16 @[22rem]/list:w-20')">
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
            <div
              v-if="row.value && !inDayTotal(row, totals.session)"
              role="cell"
              :class="cn(cell, 'hidden w-16 text-xs text-subtle-foreground @[22rem]/list:block')"
              :title="`報價停在 ${dayLabel(row.session, today)}，那一天 ${formatSignedMoney(row.day)}；不算進${dayName}損益`"
            >
              —<span class="sr-only">，報價停在 {{ dayLabel(row.session, today) }}</span>
            </div>
            <div
              v-else
              role="cell"
              :class="cn(cell, 'hidden w-16 text-xs @[22rem]/list:block', trendClass(row.day))"
            >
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
      </ul>
    </div>
    <p v-else class="border-t px-3 py-4 text-xs text-muted-foreground">
      目前沒有持有中的部位。按「記一筆」記下新的買進。
    </p>

    <!-- The year's account and the closed positions, folded away: realized on the line, the
         dividends and the closed rows inside. -->
    <section v-if="yearShown" class="border-t" aria-label="今年的已實現與已結清的部位">
      <button
        type="button"
        :aria-expanded="closedShown"
        :title="yearTitle"
        class="flex h-8 w-full items-center gap-1 px-3 text-left text-2xs text-muted-foreground hover:bg-accent hover:text-foreground"
        @click="closedShown = !closedShown"
      >
        <component :is="closedShown ? ChevronDown : ChevronRight" class="size-3.5 shrink-0" />
        <span class="min-w-0 flex-1 truncate font-medium">
          {{ closed.length > 0 ? `已結清 ${closed.length} 檔` : `${totals.year} 年` }}
        </span>
        <span class="flex shrink-0 items-center gap-1 text-xs">
          {{ closed.length > 0 ? `${totals.year} 已實現` : '已實現' }}
          <TriangleAlert
            v-if="totals.yearMissing > 0"
            class="size-3 text-warning"
            aria-hidden="true"
          />
          <Skeleton v-if="totals.yearPending > 0" class="h-3 w-14" />
          <span v-else :class="trendClass(totals.realized)">{{
            formatSignedMoney(totals.realized)
          }}</span>
          <span class="text-subtle-foreground">元</span>
        </span>
      </button>
      <template v-if="closedShown">
        <dl class="flex h-8 items-center gap-1 border-t px-3 text-xs" :title="yearTitle">
          <dt class="flex-1 pl-[1.125rem] text-muted-foreground">{{ totals.year }} 股利</dt>
          <dd class="flex items-center gap-1">
            <Skeleton v-if="totals.yearPending > 0" class="h-3 w-14" />
            <template v-else>{{ formatMoney(totals.dividends) }}</template>
            <span class="text-subtle-foreground">元</span>
            <span class="text-2xs text-subtle-foreground">預估</span>
          </dd>
        </dl>
        <p
          v-if="totals.yearMissing > 0"
          class="flex items-start gap-1 px-3 pb-1.5 pl-[1.875rem] text-2xs text-muted-foreground"
          role="status"
        >
          <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
          {{ totals.yearMissing }} 檔的紀錄無法計算，今年的已實現與股利未含。
        </p>
        <ul v-if="closed.length > 0" class="divide-y border-t">
          <li
            v-for="row in closed"
            :key="row.id"
            tabindex="0"
            class="flex h-11 cursor-default items-center gap-2 px-3 transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-offset-[-2px]"
            @click="emit('open', row.id)"
            @keydown.enter.self="emit('open', row.id)"
          >
            <div class="min-w-0 flex-1">
              <div class="truncate text-sm font-medium">{{ nameOf(row.id, row.code) }}</div>
              <div class="truncate text-2xs text-subtle-foreground">
                {{ row.code }} · {{ shortDate(row.closedOn!, today) }} 結清
              </div>
            </div>
            <div class="w-24 shrink-0 text-right">
              <Skeleton v-if="row.state === 'pending'" class="ml-auto h-4 w-14" />
              <template v-else>
                <div :class="cn('text-sm font-medium', trendClass(row.realized))">
                  {{ formatSignedMoney(row.realized) }}
                </div>
                <div class="text-2xs text-subtle-foreground">已實現</div>
              </template>
            </div>
          </li>
        </ul>
      </template>
    </section>
  </template>
</template>
