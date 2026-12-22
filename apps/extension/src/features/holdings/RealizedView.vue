<script lang="ts">
import { ref } from 'vue'

import Tooltip from '@/ui/tooltip/Tooltip'

/**
 * Which rows are open, kept while the popup or panel is: the section is unmounted under a holding
 * page, and coming back from one should find the position it was opened from still open.
 */
const expanded = ref<ReadonlySet<string>>(new Set())
</script>

<script setup lang="ts">
import { ChevronDown, ChevronRight, ChevronUp, TriangleAlert } from '@lucide/vue'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import { isTrade } from '@tickside/core/domain/position'
import { DEFAULT_HOLDINGS_SETTINGS } from '@/domain/holdings'
import { useDividendHistories } from '@/queries/company-history'
import { useKnownNames } from '@/queries/known-names'
import { useHoldings } from '@/stores/holdings'
import { useUi } from '@/stores/ui'
import { cn } from '@/ui/cn'
import { formatPercent, formatPriceOf, trendClass } from '@/ui/format'
import Skeleton from '@/ui/loading/Skeleton.vue'
import { wheelToHorizontal } from '@/ui/scroll'

import SortHeader from './SortHeader.vue'

import { adjustmentName } from './adjustment-form'
import {
  payoutsNeeded,
  positionRow,
  realizedEvents,
  realizedSummary,
  realizedYears,
  shortDate,
  type RealizedEvent,
  type RealizedHolding,
} from './holdings-view'
import { useMoney } from './use-money'
import { CODE_COLUMN, holdingsSortOf, sortRows, type HoldingsSort } from './holdings-sort'
import {
  customFrom,
  isDate,
  parsePeriod,
  periodLabel,
  periodProblem,
  periodRange,
  upcomingRange,
  storePeriod,
  type RealizedPeriod,
} from './realized-period'

/**
 * 帳務〔已實現〕(ADR 0020「介面」), as a broker's 已實現損益: a period (a calendar year, every
 * year, or the user's own dates), a 合計 row that answers what the period realized (one figure,
 * with the return on what was sold), and a row per position that realized something, closed ones
 * included. Dividends are their own column and never added to the realized gain. What the gain is
 * made of (proceeds, fees, taxes, cost) is one level down: the 合計 row opens to the sum, a
 * position's row to its sales and dividends, line by line. Every position's payouts are fetched
 * only while this page is shown (12 h fresh, persisted); nothing is quoted.
 */
const emit = defineEmits<{ open: [id: InstrumentId] }>()
// Amounts masked in work mode (use-money.ts); same names as holdings-view's formatters.
const { formatMoney, formatSignedMoney, sharesText, shareCount } = useMoney()

const store = useHoldings()
const ui = useUi()
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const today = computed(() => taipeiDate(now.value))
const holdings = computed(() => store.holdings.value ?? [])
const settings = computed(() => store.settings.value ?? DEFAULT_HOLDINGS_SETTINGS)

const period = computed(() => parsePeriod(ui.state.value.realizedPeriod, today.value))
const choose = (next: RealizedPeriod) => ui.set('realizedPeriod', storePeriod(next, today.value))

const dividends = useDividendHistories(
  () => payoutsNeeded(holdings.value, today.value, true),
  today,
)
const known = useKnownNames()
const nameOf = (id: InstrumentId, code: string) => known.nameOf(id) ?? code

const rows = computed(() =>
  holdings.value.map((holding) =>
    positionRow(holding, {
      quote: undefined,
      payouts: dividends.byId.value.get(holding.id),
      settings: settings.value,
      today: today.value,
    }),
  ),
)
const problem = computed(() => periodProblem(period.value))
// Up to today: a dividend paid later is not realized yet, only the 待發放 line under the 合計.
const summary = computed(() =>
  problem.value ? null : realizedSummary(rows.value, periodRange(period.value, today.value)),
)
const unpaid = computed(() => {
  const upcoming = problem.value ? null : upcomingRange(period.value, today.value)
  return upcoming ? realizedSummary(rows.value, upcoming).dividendIncome : 0
})
const loading = computed(() => (summary.value?.pending ?? 0) > 0)

const sort = computed(() => holdingsSortOf(ui.state.value.realizedSort, ['realized', 'dividend']))
const setSort = (next: HoldingsSort | null) => ui.set('realizedSort', next)
/** A position's figure in a sorted column, as its row shows it: `null` where it shows —. */
function sortValue({ range }: RealizedHolding, column: string): number | null {
  if (column === 'dividend') return range.dividendIncome > 0 ? range.dividendIncome : null
  return range.sales.length > 0 || range.adjustments.length > 0 ? range.realized : null
}
const sortedHoldings = computed(() =>
  sortRows(summary.value?.holdings ?? [], sort.value, (holding) => holding.row.code, sortValue),
)

/** The years with something realized, this year's always, and the one chosen (it may be empty). */
const years = computed(() => {
  const list = realizedYears(rows.value, today.value)
  const chosen = period.value
  if (chosen.kind === 'year' && !list.includes(chosen.year)) {
    return [...list, chosen.year].toSorted().toReversed()
  }
  return list
})
const firstTrade = computed(
  () =>
    holdings.value
      .flatMap((holding) => holding.trades.filter(isTrade).map((trade) => trade.date))
      .toSorted()[0],
)
const label = computed(() => periodLabel(period.value, today.value))
/** Dates in a year's lines are written without that year (`12/31`), others as everywhere. */
const dateYear = computed(() =>
  period.value.kind === 'year' ? `${period.value.year}-01-01` : today.value,
)
const emptyText = computed(() => {
  if (period.value.kind === 'all') return '還沒有賣出，也沒有股利入帳。'
  const when = period.value.kind === 'custom' ? `${label.value} 期間` : label.value
  return `${when}沒有賣出，也沒有股利入帳。`
})

/**
 * A date typed or picked. One that is not a date (the field cleared, a partial entry) cannot be a
 * period: the field goes back to the period's date, so the field and the sums never disagree. A
 * start after the end is a period, kept and flagged (`periodProblem`).
 */
function setCustom(edge: 'from' | 'to', field: HTMLInputElement) {
  const current = customFrom(period.value, today.value, firstTrade.value)
  if (current.kind !== 'custom') return
  if (isDate(field.value)) choose({ ...current, [edge]: field.value })
  else field.value = current[edge]
}

function toggle(key: string) {
  const next = new Set(expanded.value)
  if (!next.delete(key)) next.add(key)
  expanded.value = next
}

const salesText = (count: number) => (count > 0 ? `賣出 ${count} 筆` : '沒有賣出')

/**
 * A position's second line: what it did in the period, and when it closed if it did. Beside a
 * closing day the count (`more`) shows from 22rem only: a 320 px panel has room for one of them,
 * and the lines below, opened, list what it counts.
 */
function holdingLine(holding: RealizedHolding): { text: string; more: string | null } {
  const { sales, dividends: receipts, adjustments } = holding.range
  const count =
    sales.length > 0
      ? `賣出 ${sales.length} 筆`
      : adjustments.length > 0
        ? adjustmentName(adjustments[0]!)
        : `股利 ${receipts.length} 次`
  const { code, closedOn } = holding.row
  return closedOn
    ? { text: `${code} · ${shortDate(closedOn, today.value)} 結清`, more: count }
    : { text: `${code} · ${count}`, more: null }
}

const returnOf = (gain: number, basis: number) => (basis > 0 ? gain / basis : null)

/**
 * A cost rounded the way the gain is (`gain = proceeds − fee − tax − basis`, the first three in
 * whole dollars): `−round(−basis)`, so 賣出金額 − 手續費 − 稅 − 成本 adds up to the 已實現 shown
 * (`Math.round` takes x.5 up, which for a subtracted cost is the other way).
 */
const formatCost = (basis: number) => formatMoney(-Math.round(-basis))

interface SumLine {
  label: string
  note?: string
  value: number
  /** The column it sits in: a part of 已實現, or of 股利. */
  column: 'realized' | 'dividend'
  signed?: boolean
  trend?: boolean
  /** From 30rem the figure has its own column on the 合計 row: not repeated here. */
  narrowOnly?: boolean
}

/**
 * What the 合計's 已實現 is made of, a line each: proceeds less fees, taxes and cost (the sales'
 * gain), plus what splits and reductions realized; and the part of the dividends not yet paid.
 */
const sumLines = computed((): SumLine[] => {
  const s = summary.value
  if (!s) return []
  const lines: SumLine[] = []
  if (s.sales > 0) {
    lines.push(
      { label: '賣出金額', value: s.proceeds, column: 'realized' },
      { label: '賣出手續費', value: -s.fees, column: 'realized', signed: true },
      { label: '證交稅', value: -s.taxes, column: 'realized', signed: true },
      {
        label: '賣出成本',
        note: '（平均成本）',
        value: -s.salesBasis,
        column: 'realized',
        signed: true,
        narrowOnly: true,
      },
    )
  }
  if (s.realized !== s.salesGain) {
    lines.push({
      label: '分割、減資實現',
      value: s.realized - s.salesGain,
      column: 'realized',
      signed: true,
      trend: true,
    })
  }
  if (unpaid.value > 0)
    lines.push({ label: '待發放（不在合計裡）', value: unpaid.value, column: 'dividend' })
  return lines
})

const totalTitle = computed(() => {
  const s = summary.value
  if (!s) return ''
  const lines = [
    `${label.value} · ${salesText(s.sales)}`,
    `賣出金額 ${formatMoney(s.proceeds)} − 賣出手續費 ${formatMoney(s.fees)} − 證交稅 ${formatMoney(s.taxes)} − 賣出成本 ${formatCost(s.salesBasis)}（元）`,
    '報酬率 = 賣出損益 ÷ 賣出成本；成本是平均成本，含買進手續費（所以這裡的手續費只有賣出的）',
    '股利：期間內發放的現金股利（依除權息資料推算的預估值），不算進已實現',
  ]
  if (s.realized !== s.salesGain) {
    lines.splice(
      2,
      0,
      `分割、減資實現的 ${formatSignedMoney(s.realized - s.salesGain)} 也算進已實現，但不在報酬率裡：報酬率只看賣出（標「賣出」）`,
    )
  }
  return lines.join('\n')
})

function holdingTitle(holding: RealizedHolding): string {
  const { range, row } = holding
  return [
    `${nameOf(row.id, row.code)} ${row.code}`,
    // The count a narrow row leaves out.
    holdingLine(holding).more ?? undefined,
    `已實現 ${formatSignedMoney(range.realized)}${range.salesBasis > 0 ? `（${range.realized !== range.salesGain ? '賣出的報酬率，不含分割減資 ' : ''}${formatPercent(returnOf(range.salesGain, range.salesBasis))}）` : ''}`,
    `股利 ${formatMoney(range.dividendIncome)}`,
    range.salesBasis > 0 ? `賣出成本 ${formatCost(range.salesBasis)}` : undefined,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** Each line in words, whole, for its hover (a narrow panel truncates it). */
function eventTitle(event: RealizedEvent, id: InstrumentId): string {
  const date = shortDate(event.date, today.value)
  switch (event.kind) {
    case 'sale': {
      const { sale, price } = event
      return [
        `${date} 賣出 ${sharesText(sale.shares)}${price === null ? '' : ` × ${formatPriceOf(id, price)}`}`,
        `賣出金額 ${formatMoney(sale.proceeds)} − 賣出手續費 ${formatMoney(sale.fee)} − 證交稅 ${formatMoney(sale.tax)} − 成本 ${formatCost(sale.basis)} = ${formatSignedMoney(sale.gain)}（元），報酬率 ${formatPercent(returnOf(sale.gain, sale.basis))}`,
      ].join('\n')
    }
    case 'adjust':
      return `${date} ${adjustmentName(event.adjustment)} · 已實現 ${formatSignedMoney(event.adjustment.gain)} 元 · ${adjustmentEffect(event)}`
    case 'dividend':
      return dividendText(event)
  }
}

function adjustmentEffect(event: Extract<RealizedEvent, { kind: 'adjust' }>): string {
  const { adjustment } = event
  return adjustment.gain > 0
    ? `退還 ${formatMoney(adjustment.cashReturned)}，超過成本的部分算已實現`
    : '減資後不足一股，剩下的成本算損失'
}

function dividendText(event: Extract<RealizedEvent, { kind: 'dividend' }>): string {
  const { receipt } = event
  // Only what is paid by today is listed (the rest is the 合計's 待發放 line).
  const paid = receipt.payDate === null ? '發放日未公布，依除息日' : '發放'
  return `${shortDate(event.date, today.value)} ${paid} 股利 ${formatMoney(receipt.income)} 元 · ${shortDate(receipt.exDate, today.value)} 除息，每股 ${receipt.perShare} 元 × ${shareCount(receipt.sharesHeld)} 股${receipt.reducedCost > 0 ? `，攤低成本 ${formatMoney(receipt.reducedCost)}` : ''}`
}

const chip = (active: boolean) =>
  cn(
    'h-6 shrink-0 rounded-md px-2 text-xs transition-colors',
    active
      ? 'bg-accent font-medium text-foreground'
      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
  )
const field =
  'flex h-8 items-center rounded-md border border-transparent bg-surface-sunken px-2.5 focus-within:border-ring focus-within:bg-surface'
const dateInput =
  'h-full min-w-0 flex-1 bg-transparent text-xs scheme-light outline-none dark:scheme-dark'
const cell = 'shrink-0 text-right'
/** A position's or the 合計's row: as the 庫存 rows, a button that opens what it is made of. */
const rowButton =
  'flex h-11 w-full items-center gap-2 px-3 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-offset-[-2px]'
/** The lines under a position: its own sales and dividends, each figure in its column. */
const lineRow = 'flex items-center gap-2 px-3 py-1.5'
/** The 合計's sum, a line each, its figures in the 已實現 and 股利 columns. */
const sumRow = 'flex h-7 items-center gap-2 px-3 text-xs'
</script>

<template>
  <div class="@container/realized">
    <!-- The period: the years with something realized, then everything and the user's own. -->
    <div class="flex h-8 items-start gap-1 px-3">
      <div
        role="group"
        aria-label="期間"
        class="flex min-w-0 flex-1 [scrollbar-width:none] items-center gap-1 overflow-x-auto"
        @wheel="wheelToHorizontal"
      >
        <Tooltip
          v-for="year in years"
          :key="year"
          :text="`${year} 年 1/1–12/31（報稅與二代健保看的年度）`"
        >
          <button
            type="button"
            :aria-pressed="period.kind === 'year' && period.year === year"
            :class="chip(period.kind === 'year' && period.year === year)"
            @click="choose({ kind: 'year', year })"
          >
            {{ year }}
          </button>
        </Tooltip>
      </div>
      <Tooltip text="從第一筆紀錄到今天">
        <button
          type="button"
          :aria-pressed="period.kind === 'all'"
          :class="chip(period.kind === 'all')"
          @click="choose({ kind: 'all' })"
        >
          全部
        </button>
      </Tooltip>
      <Tooltip text="自訂開始與結束日">
        <button
          type="button"
          :aria-pressed="period.kind === 'custom'"
          :class="chip(period.kind === 'custom')"
          @click="choose(customFrom(period, today, firstTrade))"
        >
          自訂
        </button>
      </Tooltip>
    </div>
    <div
      v-if="period.kind === 'custom'"
      class="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 pb-2 text-xs"
    >
      <label :class="cn(field, 'w-36')">
        <input
          type="date"
          :value="period.from"
          :max="today"
          aria-label="開始日"
          :aria-invalid="problem !== null || undefined"
          :class="dateInput"
          @change="setCustom('from', $event.target as HTMLInputElement)"
        />
      </label>
      <span class="text-muted-foreground">至</span>
      <label :class="cn(field, 'w-36')">
        <input
          type="date"
          :value="period.to"
          :max="today"
          aria-label="結束日"
          :aria-invalid="problem !== null || undefined"
          :class="dateInput"
          @change="setCustom('to', $event.target as HTMLInputElement)"
        />
      </label>
      <span class="text-2xs text-subtle-foreground">含頭含尾</span>
    </div>

    <p
      v-if="problem"
      class="flex items-start gap-1 px-3 pb-1.5 text-2xs text-muted-foreground"
      role="alert"
    >
      <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
      {{ problem }}，改一下其中一個日期。
    </p>

    <template v-else-if="summary">
      <!-- Positions the sums leave out, and why (as on 庫存). -->
      <Tooltip
        v-if="summary.unavailable.length + summary.mismatched.length > 0"
        :text="
          [...summary.unavailable, ...summary.mismatched]
            .map((id) => nameOf(id, id.split(':')[1]!))
            .join('、')
        "
      >
        <p class="flex items-start gap-1 px-3 pb-1.5 text-2xs text-muted-foreground" role="status">
          <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
          <span>
            合計未含 {{ summary.unavailable.length + summary.mismatched.length }} 檔：
            <template v-if="summary.unavailable.length > 0">
              {{ summary.unavailable.length }} 檔的除權息資料沒取到，暫時無法計算。
              <button
                type="button"
                class="rounded-sm text-foreground underline underline-offset-2"
                @click="dividends.retry()"
              >
                重試
              </button>
            </template>
            <template v-if="summary.mismatched.length > 0">
              {{ summary.mismatched.length }} 檔的交易紀錄對不上（賣出多於持有），修正後才算得出來。
            </template>
          </span>
        </p>
      </Tooltip>

      <!-- The first answer still on its way, nothing to list yet. -->
      <div
        v-if="loading && summary.holdings.length === 0"
        role="status"
        aria-label="計算中"
        class="border-t"
      >
        <ul class="divide-y" aria-hidden="true">
          <li v-for="n in 3" :key="n" class="flex h-11 items-center gap-2 px-3">
            <div class="min-w-0 flex-1 space-y-1.5">
              <Skeleton class="h-3.5 w-20" />
              <Skeleton class="h-2.5 w-24" />
            </div>
            <Skeleton class="h-4 w-14" />
            <Skeleton class="h-3 w-12" />
          </li>
        </ul>
      </div>

      <p
        v-else-if="summary.holdings.length === 0"
        class="border-t px-3 py-4 text-xs text-muted-foreground"
      >
        {{ emptyText }}
      </p>

      <template v-else>
        <div class="@container/list">
          <!-- Column names and their sorts; each row's button reads its own labels. -->
          <div
            class="group/header sticky top-0 z-[1] flex h-6 items-center gap-2 border-y bg-background px-3 text-2xs text-subtle-foreground"
          >
            <div class="min-w-0 flex-1 truncate">
              <SortHeader :column="CODE_COLUMN" label="名稱" :sort="sort" @sort="setSort" /><span
                aria-hidden="true"
                >（金額：元）</span
              >
            </div>
            <div :class="cn(cell, 'w-20')">
              <SortHeader
                column="realized"
                label="已實現"
                hint="賣出損益，扣手續費與證交稅"
                :sort="sort"
                @sort="setSort"
              />
            </div>
            <div :class="cn(cell, 'w-16')">
              <SortHeader
                column="dividend"
                label="股利"
                hint="期間內發放的現金股利，不算進已實現"
                :sort="sort"
                @sort="setSort"
              />
            </div>
            <div :class="cn(cell, 'hidden w-20 @[30rem]/list:block')" aria-hidden="true">
              賣出成本
            </div>
            <div class="w-3.5 shrink-0" />
          </div>
          <ul class="divide-y" aria-label="已實現損益">
            <!-- 合計: what the period realized, the return on what was sold; opens to the sum. -->
            <li>
              <Tooltip :text="totalTitle">
                <button
                  type="button"
                  :class="rowButton"
                  :aria-expanded="expanded.has('total')"
                  @click="toggle('total')"
                >
                  <span class="min-w-0 flex-1">
                    <span class="block text-sm font-medium">合計</span>
                    <span class="block truncate text-2xs text-subtle-foreground">
                      {{ salesText(summary.sales) }}
                    </span>
                  </span>
                  <span :class="cn(cell, 'w-20')">
                    <span class="sr-only">已實現</span>
                    <Skeleton v-if="loading" class="ml-auto h-4 w-14" />
                    <template v-else>
                      <span
                        :class="
                          cn(
                            'block text-base leading-5 font-semibold',
                            trendClass(summary.realized),
                          )
                        "
                      >
                        {{ formatSignedMoney(summary.realized) }}
                      </span>
                      <span
                        v-if="summary.return !== null"
                        :class="cn('block text-2xs', trendClass(summary.return))"
                      >
                        <span class="sr-only">報酬率</span
                        ><template v-if="summary.realized !== summary.salesGain">賣出 </template
                        >{{ formatPercent(summary.return) }}
                      </span>
                    </template>
                  </span>
                  <span :class="cn(cell, 'w-16')">
                    <span class="sr-only">股利</span>
                    <Skeleton v-if="loading" class="ml-auto h-3 w-10" />
                    <span v-else class="block text-sm font-medium">
                      {{ formatMoney(summary.dividendIncome) }}
                    </span>
                  </span>
                  <span :class="cn(cell, 'hidden w-20 text-xs @[30rem]/list:block')">
                    <span class="sr-only">賣出成本</span>
                    {{ summary.salesBasis > 0 ? formatCost(summary.salesBasis) : '—' }}
                  </span>
                  <component
                    :is="expanded.has('total') ? ChevronUp : ChevronDown"
                    class="size-3.5 shrink-0 text-subtle-foreground"
                    aria-hidden="true"
                  />
                </button>
              </Tooltip>
              <!-- The sum the figure is: each part in the column it belongs to. -->
              <ul
                v-if="expanded.has('total') && !loading"
                class="border-t py-1"
                aria-label="合計的算式"
              >
                <li
                  v-for="line in sumLines"
                  :key="line.label"
                  :class="cn(sumRow, line.narrowOnly && '@[30rem]/list:hidden')"
                >
                  <span class="min-w-0 flex-1 truncate text-muted-foreground">
                    {{ line.label
                    }}<span
                      v-if="line.note"
                      class="hidden text-subtle-foreground @[22rem]/list:inline"
                      >{{ line.note }}</span
                    >
                  </span>
                  <span :class="cn(cell, 'w-20', line.trend && trendClass(line.value))">
                    <template v-if="line.column === 'realized'">{{
                      line.signed ? formatSignedMoney(line.value) : formatMoney(line.value)
                    }}</template>
                  </span>
                  <span :class="cn(cell, 'w-16')">
                    <template v-if="line.column === 'dividend'">{{
                      formatMoney(line.value)
                    }}</template>
                  </span>
                  <span class="hidden w-20 shrink-0 @[30rem]/list:block" />
                  <span class="w-3.5 shrink-0" />
                </li>
              </ul>
            </li>

            <li v-for="holding in sortedHoldings" :key="holding.row.id">
              <Tooltip :text="holdingTitle(holding)">
                <button
                  type="button"
                  :class="rowButton"
                  :aria-expanded="expanded.has(holding.row.id)"
                  @click="toggle(holding.row.id)"
                >
                  <span class="min-w-0 flex-1">
                    <span class="block truncate text-sm font-medium">{{
                      nameOf(holding.row.id, holding.row.code)
                    }}</span>
                    <span class="block truncate text-2xs text-subtle-foreground"
                      >{{ holdingLine(holding).text
                      }}<span
                        v-if="holdingLine(holding).more"
                        class="sr-only @[22rem]/list:not-sr-only"
                      >
                        · {{ holdingLine(holding).more }}</span
                      ></span
                    >
                  </span>
                  <span :class="cn(cell, 'w-20')">
                    <span class="sr-only">已實現</span>
                    <template
                      v-if="holding.range.sales.length > 0 || holding.range.adjustments.length > 0"
                    >
                      <span
                        :class="cn('block text-sm font-medium', trendClass(holding.range.realized))"
                      >
                        {{ formatSignedMoney(holding.range.realized) }}
                      </span>
                      <span
                        v-if="holding.range.salesBasis > 0"
                        :class="
                          cn(
                            'block text-2xs',
                            trendClass(returnOf(holding.range.salesGain, holding.range.salesBasis)),
                          )
                        "
                      >
                        <span class="sr-only">報酬率</span
                        ><template v-if="holding.range.realized !== holding.range.salesGain"
                          >賣出 </template
                        >{{
                          formatPercent(returnOf(holding.range.salesGain, holding.range.salesBasis))
                        }}
                      </span>
                    </template>
                    <span v-else class="text-sm text-subtle-foreground">—</span>
                  </span>
                  <span :class="cn(cell, 'w-16 text-xs')">
                    <span class="sr-only">股利</span>
                    <template v-if="holding.range.dividendIncome > 0">{{
                      formatMoney(holding.range.dividendIncome)
                    }}</template>
                    <span v-else class="text-subtle-foreground">—</span>
                  </span>
                  <span :class="cn(cell, 'hidden w-20 text-xs @[30rem]/list:block')">
                    <span class="sr-only">賣出成本</span>
                    <template v-if="holding.range.salesBasis > 0">{{
                      formatCost(holding.range.salesBasis)
                    }}</template>
                    <span v-else class="text-subtle-foreground">—</span>
                  </span>
                  <component
                    :is="expanded.has(holding.row.id) ? ChevronUp : ChevronDown"
                    class="size-3.5 shrink-0 text-subtle-foreground"
                    aria-hidden="true"
                  />
                </button>
              </Tooltip>
              <!-- Its part of the period, line by line, as a holding page's 紀錄. -->
              <ul v-if="expanded.has(holding.row.id)" class="divide-y border-t">
                <Tooltip
                  v-for="event in realizedEvents(holding)"
                  :key="`${event.kind}|${event.date}|${event.kind === 'sale' ? event.sale.index : event.kind === 'adjust' ? event.adjustment.index : event.receipt.exDate}`"
                  :text="eventTitle(event, holding.row.id)"
                >
                  <li :class="lineRow">
                    <!-- Readers get the line whole, the sale's sum too (the hover's text); the
                       columns below are for the eye. -->
                    <span class="sr-only">{{ eventTitle(event, holding.row.id) }}</span>
                    <span class="min-w-0 flex-1" aria-hidden="true">
                      <span class="block truncate text-xs">
                        <template v-if="event.kind === 'sale'">
                          <span class="font-medium">賣出</span> {{ sharesText(event.sale.shares)
                          }}<span v-if="event.price !== null" class="text-muted-foreground">
                            × {{ formatPriceOf(holding.row.id, event.price) }}</span
                          >
                        </template>
                        <template v-else-if="event.kind === 'adjust'">
                          <span class="font-medium">{{ adjustmentName(event.adjustment) }}</span>
                          <span v-if="event.adjustment.cashPerShare" class="text-muted-foreground">
                            每股退還 {{ event.adjustment.cashPerShare }} 元</span
                          >
                        </template>
                        <template v-else>
                          <!-- At 320 px the formula keeps its figures: the amount is in the 股利
                             column and the line under it says 發放, so the word goes first. -->
                          <span class="hidden font-medium @[22rem]/list:inline">股利 </span>
                          <span class="text-muted-foreground"
                            ><span class="hidden @[22rem]/list:inline">每股 </span
                            >{{ event.receipt.perShare }} 元 ×
                            {{ shareCount(event.receipt.sharesHeld) }} 股</span
                          >
                        </template>
                      </span>
                      <span class="block truncate text-2xs text-subtle-foreground">
                        {{ shortDate(event.date, dateYear) }}
                        <!-- Below 30rem the cost (the return's base); from 30rem the cost has its
                           column and the fees take its place. Each in the hover too. -->
                        <template v-if="event.kind === 'sale'"
                          ><span class="@[30rem]/list:hidden">
                            · 成本 {{ formatCost(event.sale.basis) }}</span
                          ><span class="hidden @[30rem]/list:inline">
                            · 手續費 {{ formatMoney(event.sale.fee) }} · 稅
                            {{ formatMoney(event.sale.tax) }}</span
                          ></template
                        >
                        <template v-else-if="event.kind === 'adjust'">
                          · {{ adjustmentEffect(event) }}</template
                        >
                        <template v-else-if="event.receipt.payDate === null">
                          除息 · 發放日未公布</template
                        >
                        <template v-else>
                          發放 ·
                          {{ shortDate(event.receipt.exDate, dateYear) }} 除息</template
                        >
                      </span>
                    </span>
                    <span :class="cn(cell, 'w-20')" aria-hidden="true">
                      <template v-if="event.kind === 'sale'">
                        <span class="sr-only">已實現</span>
                        <span :class="cn('block text-xs font-medium', trendClass(event.sale.gain))">
                          {{ formatSignedMoney(event.sale.gain) }}
                        </span>
                        <span
                          :class="
                            cn(
                              'block text-2xs',
                              trendClass(returnOf(event.sale.gain, event.sale.basis)),
                            )
                          "
                        >
                          {{ formatPercent(returnOf(event.sale.gain, event.sale.basis)) }}
                        </span>
                      </template>
                      <template v-else-if="event.kind === 'adjust'">
                        <span class="sr-only">已實現</span>
                        <span
                          :class="
                            cn('block text-xs font-medium', trendClass(event.adjustment.gain))
                          "
                        >
                          {{ formatSignedMoney(event.adjustment.gain) }}
                        </span>
                      </template>
                    </span>
                    <span :class="cn(cell, 'w-16 text-xs')" aria-hidden="true">
                      <template v-if="event.kind === 'dividend'">
                        <span class="sr-only">股利</span>
                        {{ formatMoney(event.receipt.income) }}
                      </template>
                    </span>
                    <span
                      :class="cn(cell, 'hidden w-20 text-xs @[30rem]/list:block')"
                      aria-hidden="true"
                    >
                      <template v-if="event.kind === 'sale'">
                        <span class="sr-only">成本</span>
                        {{ formatCost(event.sale.basis) }}
                      </template>
                    </span>
                    <span class="w-3.5 shrink-0" />
                  </li>
                </Tooltip>
                <li class="flex justify-end px-1.5 py-1">
                  <button
                    type="button"
                    class="inline-flex h-6 items-center gap-0.5 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
                    @click="emit('open', holding.row.id)"
                  >
                    {{ nameOf(holding.row.id, holding.row.code) }}的全部紀錄<ChevronRight
                      class="size-3"
                    />
                  </button>
                </li>
              </ul>
            </li>
          </ul>
        </div>
        <p class="border-t px-3 py-2 text-2xs text-subtle-foreground">
          已實現依成交日計入，成本是平均成本（含買進手續費），報酬率 = 賣出損益 ÷
          賣出成本。股利依發放日計入（發放日未公布的依除息日），今天以後才發放的不算，是依除權息資料推算的預估值，未扣二代健保補充保費與匯費，不算進已實現。
        </p>
      </template>
    </template>
  </div>
</template>
