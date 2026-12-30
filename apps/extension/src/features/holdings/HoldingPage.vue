<script setup lang="ts">
import { daysBetween } from '@tickside/core/domain/dates'
import { ChevronRight, Info, Plus, Trash2, TriangleAlert } from '@lucide/vue'
import { useIntervalFn, useNow } from '@vueuse/core'
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui'
import { computed, nextTick, ref, useTemplateRef } from 'vue'

import { replayPosition, yearTotals } from '@tickside/core/compute/positions'
import { parseInstrumentId, type InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import { DEFAULT_HOLDINGS_SETTINGS } from '@/domain/holdings'
import { describeFailure } from '@/queries/errors'
import { useDividendHistory } from '@/queries/company-history'
import { useKnownNames } from '@/queries/known-names'
import { useQuotes } from '@/queries/quotes'
import { useAlerts } from '@/stores/alerts'
import { useHoldings } from '@/stores/holdings'
import { cn } from '@/ui/cn'
import InlineConfirm from '@/ui/confirm/InlineConfirm.vue'
import { formatPercent, formatPrice, formatPriceOf, trendClass } from '@/ui/format'
import Skeleton from '@/ui/loading/Skeleton.vue'
import { usePageState } from '@/ui/page/page-memory'
import PageHeader from '@/ui/page/PageHeader.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import { adjustmentName, ratioText } from './adjustment-form'
import { removeHoldingWithUndo } from './holding-actions'
import {
  dayLabel,
  dividendSums,
  positionRow,
  priceForReturn,
  shortDate,
  suggestsMissingSplit,
  unpaidDividends,
} from './holdings-view'
import MoneyRevealButton from './MoneyRevealButton.vue'
import { useMoney } from './use-money'
import { holdingAlertsOf, stopsUnavailableLabel, stopsUnavailableReason } from './stop-alerts'
import StopAlertsSection from './StopAlertsSection.vue'
import { cashOf, kindOf } from './trade-form'

/**
 * One holding (ADR 0020), in the shape of the app's other pages rather than one long scroll. It
 * answers what the row it was opened from does not: how much this position is up or down (one
 * figure, in the title row where the detail page has its price), what it is worth against what it
 * cost, and the prices a sale is weighed against (two lines under the title); then 停損停利
 * folded into one line, and the histories (which only grow) behind tabs like the detail page's:
 * 紀錄 (every trade and split; a row opens it for editing), 股利 (worked out from the payouts),
 * 年度 (with a 合計 row across years while held). Each figure has one place on the page.
 * Its quote polls only while it is held and this page is open.
 */
const props = defineProps<{ id: InstrumentId }>()
const emit = defineEmits<{
  back: []
  record: [side: 'buy' | 'sell' | 'adjust']
  edit: [index: number]
  editAlert: [alertId: string]
  openInstrument: []
}>()
// Amounts masked in work mode (use-money.ts); same names as holdings-view's formatters.
const { formatMoney, formatSignedMoney, sharesText, shareCount } = useMoney()

const store = useHoldings()
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const today = computed(() => taipeiDate(now.value))
const settings = computed(() => store.settings.value ?? DEFAULT_HOLDINGS_SETTINGS)
const holding = computed(() => store.holdingOf(props.id))
const code = parseInstrumentId(props.id).code

const dividends = useDividendHistory(() => props.id, today)
const payouts = computed(() =>
  dividends.data.value ? dividends.data.value.payouts : dividends.isError.value ? null : undefined,
)
// Quoted only while held (a stock dividend only ever adds shares, so payouts still loading
// cannot hide a holding).
const quotedIds = computed(() => {
  const trades = holding.value?.trades
  if (!trades) return []
  const shape = replayPosition(trades, { payouts: payouts.value ?? [] })
  return shape.shares > 0 || shape.oversold ? [props.id] : []
})
const quotes = useQuotes(quotedIds)
const quote = computed(() => quotes.data.value[props.id])
const known = useKnownNames(() => !quote.value?.name)
const name = computed(() => quote.value?.name ?? known.nameOf(props.id) ?? code)

/** The tab shown: 紀錄 on opening, the same one on coming back (詳情 is there from all of them). */
const tab = usePageState<'records' | 'dividends' | 'years'>('tab', 'records')

const row = computed(() =>
  holding.value
    ? positionRow(holding.value, {
        quote: quote.value,
        payouts: payouts.value,
        settings: settings.value,
        today: today.value,
      })
    : null,
)
const ledger = computed(() => row.value?.ledger)
const ok = computed(() => row.value?.state === 'ok')
const held = computed(() => (ledger.value?.shares ?? 0) > 0)

/**
 * The title row's second line; `days` shows from 30rem (the figure beside it takes the room), and
 * the hover has it all. A held position's shares are with its figures (beside the average cost),
 * not here: in a 320 px panel this line has room for the code only.
 */
const subtitle = computed(() => {
  if (!ledger.value) return { text: code, days: null }
  if (!held.value && !ledger.value.oversold) {
    const closedOn = row.value?.closedOn
    return {
      text: `${code} · ${closedOn ? `${shortDate(closedOn, today.value)} 結清` : '已結清'}`,
      days: null,
    }
  }
  const days = ledger.value.openedOn ? daysBetween(ledger.value.openedOn, today.value) : null
  return {
    text: held.value ? code : `${code} · ${sharesText(ledger.value.shares)}`,
    days: days !== null ? `持有 ${days} 天` : null,
  }
})

const dayName = computed(() => (row.value ? dayLabel(row.value.session, today.value) : '今日'))
/** The quote is still on its way: a figure that needs it shows a skeleton, not 「—」. */
const quoting = computed(() => held.value && quotes.isLoading.value && !row.value?.value)
/** The cash dividends worked out, as income and as what lowered the cost. */
const received = computed(() => (ledger.value ? dividendSums(ledger.value) : null))
/** The lowest price on a tick at which selling breaks even. */
const breakEven = computed(() =>
  ok.value && held.value && ledger.value
    ? priceForReturn(props.id, ledger.value, 0, settings.value, today.value, 'up')
    : null,
)

/**
 * The page's one figure, in the title row: the position's unrealized gain while held, what all
 * its sales came to once closed. `null` while the figures are not worked out (the notes under
 * the title say why); its value is `null` when a held position has no quote.
 */
const headline = computed(() => {
  const r = row.value
  if (!r || r.state !== 'ok') return null
  if (held.value) {
    const v = r.value
    return {
      label: '未實現',
      value: v?.unrealized ?? null,
      ratio: v?.return ?? null,
      // The selling costs live here: they are how this figure is worked out, not a figure of
      // their own.
      hint: v
        ? `市值 ${formatMoney(v.marketValue)} − 預估賣出手續費 ${formatMoney(v.sellFee)} − 證交稅 ${formatMoney(v.sellTax)} − 成本 ${formatMoney(r.ledger.cost)}（元）；停損停利提醒用的是同一個數字。報酬率是未實現 ÷ 成本`
        : '市值扣掉預估的賣出手續費與證交稅，再減去成本；停損停利提醒用的是同一個數字',
    }
  }
  return {
    label: '已實現',
    value: lifetimeRealized.value,
    ratio: null,
    hint: '每筆賣出：成交金額 − 手續費 − 證交稅 − 平均成本 × 股數，加總；和「年度」的各年相加相同',
  }
})
/** The figures are on their way: the title row shows a placeholder, not 「—」. */
const headlineLoading = computed(() => row.value?.state === 'pending' || quoting.value)

/** Cash dividends set to lower the cost: not income, already off the cost (and in the gains). */
const reducedCost = computed(() =>
  ok.value && received.value && received.value.reducedCost > 0 ? received.value.reducedCost : null,
)
const REDUCED_COST_HINT = '設定為「現金股利攤低成本」的股利：已從成本扣掉，不算進股利'

const KIND_LABEL = { buy: '買進', sell: '賣出', opening: '期初' } as const
const joined = (parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ')

/**
 * Newest first; each keeps its index in the stored history (what the editor edits). A split or
 * capital reduction says what it did to the shares: `applied` only once the figures stand (the
 * shares before it can include a stock dividend), `null` when nothing was held then.
 */
const records = computed(() => {
  const r = row.value
  if (!r) return []
  const figures = r.state === 'ok'
  const gains = new Map(r.ledger.sales.map((sale) => [sale.index, sale.gain]))
  const applied = new Map(r.ledger.adjustments.map((entry) => [entry.index, entry]))
  return r.trades
    .map((record, index) => {
      if (record.side === 'adjust') {
        const effect = figures ? (applied.get(index) ?? null) : undefined
        const label = `${adjustmentName(record)} 每 1 股變成 ${ratioText(record.ratio)} 股`
        const detail = [
          record.cashPerShare ? `每股退還 ${record.cashPerShare} 元` : '股數調整，成本不變',
          record.note,
        ]
        return { kind: 'adjust' as const, record, index, label, effect, detail: joined(detail) }
      }
      const tradeKind = kindOf(record) as 'buy' | 'sell' | 'opening'
      const detail =
        tradeKind === 'opening'
          ? ['每股成本，含手續費', record.note]
          : [
              `手續費 ${formatMoney(record.fee)}`,
              tradeKind === 'sell' ? `稅 ${formatMoney(record.tax)}` : undefined,
              record.note,
            ]
      return {
        kind: 'trade' as const,
        trade: record,
        index,
        tradeKind,
        // In full for the hover: a narrow panel truncates it.
        label: `${KIND_LABEL[tradeKind]} ${sharesText(record.shares)} × ${formatPriceOf(props.id, record.price)}`,
        detail: joined(detail),
        gain: figures ? gains.get(index) : undefined,
        oversold: r.ledger.oversold?.index === index,
      }
    })
    .toReversed()
})

const receipts = computed(() =>
  (ok.value ? (ledger.value?.dividends ?? []) : []).toReversed().map((receipt) => ({
    ...receipt,
    // In full for the hover: a narrow panel truncates the row.
    text: joined([
      `${shortDate(receipt.exDate, today.value)} ${receipt.kind === 'cash' ? '除息 現金' : '除權 股票'} 每股 ${receipt.perShare} 元 × ${shareCount(receipt.sharesHeld)} 股`,
      receipt.payDate ? `${shortDate(receipt.payDate, today.value)} 發放` : '發放日未公布',
      receipt.kind === 'cash' && receipt.reducedCost > 0
        ? `攤低成本 ${formatMoney(receipt.reducedCost)}`
        : undefined,
    ]),
  })),
)
const years = computed(() => {
  const r = row.value
  if (!r || !ok.value) return []
  const unpaid = unpaidDividends(r.ledger, today.value)
  return yearTotals(r.trades, r.ledger).map((year) => ({
    ...year,
    unpaid: unpaid.get(year.year) ?? 0,
  }))
})
/** The years added up: what the position has realized and paid since it was opened. */
type YearRow = (typeof years.value)[number]
const yearsSum = computed(() =>
  years.value.reduce(
    (sum, year) => ({
      realized: sum.realized + year.realized,
      dividends: sum.dividends + year.dividends,
      fees: sum.fees + year.fees,
      taxes: sum.taxes + year.taxes,
    }),
    { realized: 0, dividends: 0, fees: 0, taxes: 0 },
  ),
)
/** All the sales (and cash-returning reductions) ever: a closed position's figure. */
const lifetimeRealized = computed(() => yearsSum.value.realized)
/**
 * 年度's 合計 row: while held, and only when it adds something up, a column with figures in two
 * years or more. Over one year the row is its own total, and a dividend paid in the next year
 * alone makes two rows whose sum repeats each cell. A closed position's total heads the page.
 */
const yearsTotalShown = computed(
  () =>
    held.value &&
    // The table's columns: 手續費與稅 is one.
    [
      (year: YearRow) => year.realized,
      (year: YearRow) => year.dividends,
      (year: YearRow) => year.fees + year.taxes,
    ].some((cell) => years.value.filter((year) => cell(year) !== 0).length > 1),
)
/** Whether to ask about a split left out (`suggestsMissingSplit`). */
const askSplit = computed(() => (row.value ? suggestsMissingSplit(row.value) : false))

const mismatchNote = computed(() => {
  const oversold = row.value?.state === 'mismatch' ? row.value.ledger.oversold : null
  if (!oversold) return null
  return `${shortDate(oversold.date, today.value)} 賣出 ${shareCount(oversold.selling)} 股，但當時只持有 ${shareCount(oversold.held)} 股。可能是之前的分割或減資沒有記、除權息資料缺了配股，或這筆交易的股數有誤。`
})

const alerts = useAlerts()
/** The 停損停利 line: while shares are held (or oversold), or while stops are left to remove. */
const stopsShown = computed(
  () =>
    held.value ||
    (ledger.value?.oversold ?? null) !== null ||
    holdingAlertsOf(alerts.alerts.value, props.id).length > 0,
)

/** Why 股利 and 年度 have nothing to show: the position's figures are not worked out. */
const figuresMissing = computed(() => {
  switch (row.value?.state) {
    case 'pending':
      return '除權息資料載入中…'
    case 'unavailable':
      return '股利資料沒取到，暫時算不出來（見上方的重試）。'
    case 'mismatch':
      return '交易紀錄對不上，修正後才算得出來。'
    default:
      return '還沒有紀錄。'
  }
})

/**
 * Deleting every record asks first (DESIGN.md「刪除的確認」): the whole history goes, on every
 * device, and its undo is one toast. The undo stays after the confirmation.
 */
const confirmingDelete = ref(false)
const deleteButton = useTemplateRef<HTMLButtonElement>('deleteButton')
const deleteQuestion = computed(
  () =>
    `刪除${name.value}的 ${holding.value?.trades.length ?? 0} 筆紀錄？其他電腦上的也會一起刪除。`,
)

function removeAll() {
  confirmingDelete.value = false
  removeHoldingWithUndo(store, props.id, name.value)
  emit('back')
}

async function cancelDelete() {
  confirmingDelete.value = false
  await nextTick()
  deleteButton.value?.focus()
}

/**
 * The trade and dividend rows: a date column as wide as `2025/12/11` (a date of another year
 * fits, and both lists line up), the content, and the amount.
 */
const ledgerRow = 'grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-x-2 px-3 py-1.5'
const linkButton = 'rounded-sm text-foreground underline underline-offset-2'
/** As the detail page's tabs (`ZoneTabRow.vue`), without its zoom. */
const tabTrigger =
  'relative -mb-px flex h-9 shrink-0 items-center gap-1 border-b-2 border-transparent text-muted-foreground transition-colors hover:text-foreground data-[state=active]:border-foreground data-[state=active]:font-medium data-[state=active]:text-foreground'
const textButton =
  'inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground'
/** The lines of small figures under the title: label and value pairs that wrap between pairs. */
const figureLine = 'flex flex-wrap gap-x-3 gap-y-0.5'
const figure = 'flex gap-1 whitespace-nowrap'
const figureLabel = 'text-muted-foreground'
/** A tab's one line when its figures cannot be worked out yet. */
const tabNote = 'px-3 py-3 text-xs text-muted-foreground'
</script>

<template>
  <article class="@container/holding">
    <PageHeader :title="name" @back="emit('back')">
      <template #subtitle>
        <Tooltip :text="subtitle.days ? `${subtitle.text} · ${subtitle.days}` : subtitle.text">
          <span class="min-w-0 truncate"
            >{{ subtitle.text
            }}<span v-if="subtitle.days" class="hidden @[30rem]/holding:inline">
              · {{ subtitle.days }}</span
            ></span
          >
        </Tooltip>
      </template>
      <!-- The page's one figure, where the detail page has its price. -->
      <Tooltip v-if="headline" :text="headline.hint">
        <div role="group" :aria-label="headline.label" class="shrink-0 text-right">
          <div
            v-if="headline.value === null && headlineLoading"
            class="space-y-1.5"
            role="status"
            aria-label="計算中"
          >
            <Skeleton class="ml-auto h-5 w-20" />
            <Skeleton class="ml-auto h-3 w-14" />
          </div>
          <template v-else>
            <div :class="cn('text-xl font-semibold', trendClass(headline.value))">
              {{ formatSignedMoney(headline.value)
              }}<span class="ml-0.5 text-xs font-normal text-muted-foreground">元</span>
            </div>
            <div class="text-xs">
              <span class="text-muted-foreground">{{ headline.label }}</span>
              <span
                v-if="headline.ratio !== null"
                :class="cn('ml-1 font-medium', trendClass(headline.ratio))"
                >{{ formatPercent(headline.ratio) }}</span
              >
            </div>
          </template>
        </div>
      </Tooltip>
      <div
        v-else-if="row?.state === 'pending'"
        class="shrink-0 space-y-1.5"
        role="status"
        aria-label="計算中"
      >
        <Skeleton class="ml-auto h-5 w-20" />
        <Skeleton class="ml-auto h-3 w-14" />
      </div>
      <Tooltip text="報價、K 線與籌碼">
        <button
          type="button"
          class="inline-flex h-6 shrink-0 items-center gap-0.5 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
          @click="emit('openInstrument')"
        >
          詳情<ChevronRight class="size-3" />
        </button>
      </Tooltip>
      <MoneyRevealButton />
    </PageHeader>

    <div
      v-if="store.state.value === undefined"
      class="space-y-2 border-t px-3 py-3"
      role="status"
      aria-label="載入中"
    >
      <Skeleton v-for="n in 4" :key="n" class="h-3 w-full" />
    </div>
    <p v-else-if="!holding" class="border-t px-3 py-6 text-xs text-muted-foreground">
      這檔沒有庫存紀錄（可能已在其他電腦刪除）。
    </p>

    <template v-else>
      <!-- Under the title: what the figure is made of, and what a sale is weighed against. -->
      <section aria-label="部位">
        <div
          v-if="row?.state === 'pending'"
          class="space-y-1.5 px-3 pt-0.5 pb-2.5"
          aria-hidden="true"
        >
          <Skeleton class="h-3 w-56 max-w-full" />
          <Skeleton class="h-3 w-40" />
        </div>
        <div
          v-else-if="row?.state === 'unavailable'"
          role="alert"
          class="space-y-1 border-t px-3 py-2.5 text-xs"
        >
          <p class="flex items-start gap-1">
            <TriangleAlert class="mt-0.5 size-3 shrink-0 text-warning" aria-hidden="true" />
            股利資料沒取到，暫時無法計算這檔的成本與損益（配股會改變股數）。
          </p>
          <p class="pl-4 text-2xs text-muted-foreground">
            {{ describeFailure(dividends.error.value) }}
            <button type="button" :class="cn(linkButton, 'ml-1')" @click="dividends.refetch()">
              重試
            </button>
          </p>
        </div>
        <div v-else-if="mismatchNote" role="alert" class="space-y-1 border-t px-3 py-2.5 text-xs">
          <p class="flex items-start gap-1">
            <TriangleAlert class="mt-0.5 size-3 shrink-0 text-warning" aria-hidden="true" />
            <span>交易紀錄對不上：{{ mismatchNote }}</span>
          </p>
          <p class="pl-4 text-2xs">
            <button type="button" :class="linkButton" @click="emit('record', 'adjust')">
              記一筆分割或減資
            </button>
          </p>
        </div>

        <div v-else-if="row && ok" class="space-y-0.5 px-3 pt-0.5 pb-2.5 text-xs">
          <!-- Held: the figure's parts and the day, then the prices to sell against. -->
          <template v-if="held">
            <dl :class="figureLine">
              <Tooltip text="持有股數的市值，依現價">
                <div :class="figure">
                  <dt :class="figureLabel">市值</dt>
                  <dd>
                    <Skeleton v-if="quoting" class="h-3 w-16" />
                    <template v-else>{{ formatMoney(row.value?.marketValue) }} 元</template>
                  </dd>
                </div>
              </Tooltip>
              <Tooltip text="持有股數的成本，含買進手續費">
                <div :class="figure">
                  <dt :class="figureLabel">成本</dt>
                  <dd>{{ formatMoney(row.ledger.cost) }} 元</dd>
                </div>
              </Tooltip>
              <Tooltip v-if="reducedCost !== null" :text="REDUCED_COST_HINT">
                <div :class="figure">
                  <dt :class="figureLabel">攤低成本</dt>
                  <dd>
                    {{ formatMoney(reducedCost) }} 元<span
                      class="ml-1 text-2xs text-subtle-foreground"
                      >預估</span
                    >
                  </dd>
                </div>
              </Tooltip>
              <Tooltip
                :text="
                  dayName === '今日'
                    ? '和昨收比：昨天以前持有的股數依昨收，今天的買賣依成交價，扣手續費與稅'
                    : `今天不是交易日，這是 ${dayName} 那一天的損益`
                "
              >
                <div :class="figure">
                  <dt :class="figureLabel">
                    {{ dayName === '今日' ? '今日' : `${dayName} 損益` }}
                  </dt>
                  <dd :class="trendClass(row.day)">
                    <Skeleton v-if="quoting" class="h-3 w-12" />
                    <template v-else>{{ formatSignedMoney(row.day) }} 元</template>
                  </dd>
                </div>
              </Tooltip>
            </dl>
            <dl :class="figureLine">
              <div :class="figure">
                <dt :class="figureLabel">股數</dt>
                <dd>{{ sharesText(row.ledger.shares) }}</dd>
              </div>
              <Tooltip text="移動平均，含買進手續費">
                <div :class="figure">
                  <dt :class="figureLabel">平均成本</dt>
                  <dd>{{ formatPrice(row.ledger.averageCost) }}</dd>
                </div>
              </Tooltip>
              <Tooltip text="賣出後扣手續費與證交稅不賠的最低價（對齊升降單位）">
                <div :class="figure">
                  <dt :class="figureLabel">兩平價</dt>
                  <dd>{{ breakEven === null ? '—' : formatPriceOf(id, breakEven) }}</dd>
                </div>
              </Tooltip>
            </dl>
          </template>
          <!-- Closed: what it came to besides the sales (the figure in the title row). -->
          <dl v-else :class="figureLine">
            <Tooltip
              text="依除權息資料與持股推算的現金股利合計，未扣二代健保補充保費與匯費；和「年度」的各年相加相同"
            >
              <div :class="figure">
                <dt :class="figureLabel">股利</dt>
                <dd>
                  {{ formatMoney(received?.income) }} 元<span
                    class="ml-1 text-2xs text-subtle-foreground"
                    >預估</span
                  >
                </dd>
              </div>
            </Tooltip>
            <Tooltip v-if="reducedCost !== null" :text="REDUCED_COST_HINT">
              <div :class="figure">
                <dt :class="figureLabel">攤低成本</dt>
                <dd>
                  {{ formatMoney(reducedCost) }} 元<span
                    class="ml-1 text-2xs text-subtle-foreground"
                    >預估</span
                  >
                </dd>
              </div>
            </Tooltip>
          </dl>
          <!-- A split left out reads as a loss of most of the value (0050 after 1 拆 4). -->
          <p v-if="askSplit" class="flex items-start gap-1 pt-2 text-2xs text-muted-foreground">
            <Info class="mt-px size-3 shrink-0 text-subtle-foreground" aria-hidden="true" />
            <span>
              帳上虧損超過一半。如果持有期間這檔分割過（例如一拆四），要記一筆分割，之前買的股數與成本才會換算。
              <button type="button" :class="linkButton" @click="emit('record', 'adjust')">
                記一筆分割或減資
              </button>
            </span>
          </p>
        </div>

        <StopAlertsSection
          v-if="stopsShown"
          :instrument-id="id"
          :position="ok && held && ledger ? { shares: ledger.shares, cost: ledger.cost } : null"
          :unavailable="{
            label: stopsUnavailableLabel(row?.state ?? null),
            reason: stopsUnavailableReason(row?.state ?? null, held),
          }"
          :settings="settings"
          :today="today"
          @edit="emit('editAlert', $event)"
        />
      </section>

      <!-- The histories, which only grow: behind tabs, as on the detail page. The row sticks
           under the header, so 買進／賣出 stay in reach down a long list. -->
      <TabsRoot v-model="tab" class="mt-1.5">
        <div
          class="sticky top-[var(--page-header-height,0px)] z-[1] flex h-[37px] items-end gap-2 border-y bg-background pr-1.5 pl-3"
        >
          <TabsList class="flex h-9 min-w-0 flex-1 items-end gap-5 text-xs" aria-label="紀錄分頁">
            <TabsTrigger value="records" :class="tabTrigger">
              紀錄<span class="text-2xs font-normal text-subtle-foreground">{{
                holding.trades.length
              }}</span>
            </TabsTrigger>
            <TabsTrigger value="dividends" :class="tabTrigger">
              股利<span
                v-if="ok && receipts.length > 0"
                class="text-2xs font-normal text-subtle-foreground"
                >{{ receipts.length }}</span
              >
            </TabsTrigger>
            <TabsTrigger value="years" :class="tabTrigger">年度</TabsTrigger>
          </TabsList>
          <div class="flex h-9 shrink-0 items-center">
            <button type="button" :class="textButton" @click="emit('record', 'buy')">
              <Plus class="size-3.5" />買進
            </button>
            <button v-if="held" type="button" :class="textButton" @click="emit('record', 'sell')">
              <Plus class="size-3.5" />賣出
            </button>
          </div>
        </div>

        <!-- Trades, splits and capital reductions, newest first. tabindex -1: the rows are the
             Tab stops (reka's default 0 would add one over the same content). -->
        <TabsContent value="records" tabindex="-1">
          <ul class="divide-y">
            <li v-for="item in records" :key="item.index">
              <button
                v-if="item.kind === 'adjust'"
                type="button"
                :class="
                  cn(
                    ledgerRow,
                    'relative w-full text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-offset-[-2px]',
                  )
                "
                @click="emit('edit', item.index)"
              >
                <!-- The row reads as it shows (its warning and effect too), after the action. -->
                <span class="sr-only">編輯</span>
                <span class="text-xs">{{ shortDate(item.record.date, today) }}</span>
                <Tooltip :text="item.label">
                  <span class="min-w-0 truncate text-xs">
                    <span class="font-medium">{{ adjustmentName(item.record) }}</span>
                    <span class="text-muted-foreground">
                      每 1 股變成 {{ ratioText(item.record.ratio) }} 股</span
                    >
                  </span>
                </Tooltip>
                <span class="text-right text-xs">
                  <template v-if="item.effect"
                    >{{ sharesText(item.effect.sharesBefore) }} →
                    {{ sharesText(item.effect.sharesAfter) }}</template
                  >
                  <template v-else-if="item.effect === null">—</template>
                </span>

                <span />
                <Tooltip :text="item.detail">
                  <span class="min-w-0 truncate text-2xs text-subtle-foreground">
                    <template v-if="item.record.cashPerShare"
                      >每股退還 {{ item.record.cashPerShare }} 元</template
                    >
                    <template v-else>股數調整，成本不變</template>
                    <template v-if="item.record.note"> · {{ item.record.note }}</template>
                  </span>
                </Tooltip>
                <span class="text-right text-2xs text-subtle-foreground">
                  <template v-if="item.effect === null">當時沒有持股</template>
                  <template v-else-if="item.effect && item.effect.cashReturned > 0"
                    >退還 {{ formatMoney(item.effect.cashReturned) }}</template
                  >
                  <template v-else-if="item.effect">持有股數</template>
                </span>
              </button>
              <button
                v-else
                type="button"
                :class="
                  cn(
                    ledgerRow,
                    'relative w-full text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-offset-[-2px]',
                  )
                "
                @click="emit('edit', item.index)"
              >
                <span class="sr-only">編輯</span>
                <span class="text-xs">{{ shortDate(item.trade.date, today) }}</span>
                <Tooltip :text="item.label">
                  <span class="min-w-0 truncate text-xs">
                    <span class="font-medium">{{ KIND_LABEL[item.tradeKind] }}</span>
                    {{ sharesText(item.trade.shares) }}
                    <span class="text-muted-foreground"
                      >× {{ formatPriceOf(id, item.trade.price) }}</span
                    >
                  </span>
                </Tooltip>
                <span class="text-right text-xs">{{ formatMoney(cashOf(item.trade)) }}</span>

                <span class="text-2xs text-subtle-foreground">{{
                  item.trade.dayTrade ? '當沖' : ''
                }}</span>
                <Tooltip :text="item.detail">
                  <span class="min-w-0 truncate text-2xs text-subtle-foreground">
                    <template v-if="item.tradeKind === 'opening'">每股成本，含手續費</template>
                    <template v-else>
                      手續費 {{ formatMoney(item.trade.fee)
                      }}<template v-if="item.tradeKind === 'sell'">
                        · 稅 {{ formatMoney(item.trade.tax) }}</template
                      >
                    </template>
                    <template v-if="item.trade.note"> · {{ item.trade.note }}</template>
                  </span>
                </Tooltip>
                <span
                  :class="
                    cn(
                      'text-right text-2xs',
                      item.gain !== undefined ? trendClass(item.gain) : 'text-subtle-foreground',
                    )
                  "
                >
                  <template v-if="item.oversold">
                    <TriangleAlert class="inline size-3 text-warning" aria-hidden="true" /> 超過持有
                  </template>
                  <template v-else-if="item.gain !== undefined"
                    >已實現 {{ formatSignedMoney(item.gain) }}</template
                  >
                  <template v-else>{{
                    item.tradeKind === 'sell' ? '實收' : item.tradeKind === 'buy' ? '付出' : '成本'
                  }}</template>
                </span>
              </button>
            </li>
          </ul>
        </TabsContent>

        <!-- Dividends worked out from the payouts and the shares held. -->
        <TabsContent value="dividends" tabindex="-1">
          <template v-if="ok">
            <ul v-if="receipts.length > 0" class="divide-y">
              <Tooltip
                v-for="receipt in receipts"
                :key="`${receipt.kind}:${receipt.exDate}`"
                :text="receipt.text"
              >
                <li :class="ledgerRow">
                  <span class="text-xs">{{ shortDate(receipt.exDate, today) }}</span>
                  <span class="min-w-0 truncate text-xs">
                    {{ receipt.kind === 'cash' ? '現金' : '股票' }}
                    <span class="text-muted-foreground"
                      >每股 {{ receipt.perShare }} 元 ×
                      {{ shareCount(receipt.sharesHeld) }} 股</span
                    >
                  </span>
                  <span class="text-right text-xs">
                    {{
                      receipt.kind === 'cash'
                        ? `${formatMoney(receipt.amount)} 元`
                        : `${shareCount(receipt.shares)} 股`
                    }}
                  </span>
                  <span class="text-2xs text-subtle-foreground">{{
                    receipt.kind === 'cash' ? '除息' : '除權'
                  }}</span>
                  <span class="min-w-0 truncate text-2xs text-subtle-foreground">
                    {{
                      receipt.payDate ? `${shortDate(receipt.payDate, today)} 發放` : '發放日未公布'
                    }}
                    <template v-if="receipt.kind === 'cash' && receipt.reducedCost > 0">
                      · 攤低成本 {{ formatMoney(receipt.reducedCost) }}</template
                    >
                    <template v-if="receipt.kind === 'stock'"> · 零成本加進部位</template>
                  </span>
                  <span />
                </li>
              </Tooltip>
            </ul>
            <p v-else :class="tabNote">持有期間還沒有除權息。</p>
            <p class="px-3 pt-2 pb-3 text-2xs text-subtle-foreground">
              依除權息資料與除權息前一天的持股推算；預估，未扣二代健保補充保費與匯費。
            </p>
          </template>
          <p v-else :class="tabNote">{{ figuresMissing }}</p>
        </TabsContent>

        <!-- Year sums: realized gains, dividends, and what trading cost. -->
        <TabsContent value="years" tabindex="-1">
          <div v-if="ok && years.length > 0" role="table" aria-label="年度彙總">
            <div
              role="row"
              class="flex h-6 items-center gap-2 border-b px-3 text-2xs text-subtle-foreground"
            >
              <span role="columnheader" class="shrink-0 whitespace-nowrap">年度（金額：元）</span>
              <span role="columnheader" class="min-w-0 flex-1 text-right">已實現</span>
              <Tooltip text="現金股利，依發放日計入年度；預估">
                <span role="columnheader" class="w-16 shrink-0 text-right">股利</span>
              </Tooltip>
              <span role="columnheader" class="w-16 shrink-0 text-right">手續費與稅</span>
            </div>
            <!-- Across the years, first as in 庫存's list: the position's realized and paid so far. -->
            <div
              v-if="yearsTotalShown"
              role="row"
              class="flex h-7 items-center gap-2 border-b px-3 text-xs"
            >
              <span role="rowheader" class="shrink-0 font-medium whitespace-nowrap">合計</span>
              <span
                role="cell"
                :class="
                  cn('min-w-0 flex-1 text-right font-semibold', trendClass(yearsSum.realized))
                "
                >{{ formatSignedMoney(yearsSum.realized) }}</span
              >
              <span role="cell" class="w-16 shrink-0 text-right font-semibold">{{
                formatMoney(yearsSum.dividends)
              }}</span>
              <Tooltip
                :text="`手續費 ${formatMoney(yearsSum.fees)}、證交稅 ${formatMoney(yearsSum.taxes)}`"
              >
                <span role="cell" class="w-16 shrink-0 text-right font-semibold">{{
                  formatMoney(yearsSum.fees + yearsSum.taxes)
                }}</span>
              </Tooltip>
            </div>
            <div
              v-for="year in years"
              :key="year.year"
              role="row"
              class="flex h-7 items-center gap-2 border-b px-3 text-xs last:border-b-0"
            >
              <!-- The year keeps its 待發放 whole; 已實現 takes what is left (still a 7-digit sum
                   at 320 px). -->
              <span role="cell" class="shrink-0 whitespace-nowrap">
                {{ year.year }}
                <Tooltip
                  v-if="year.unpaid > 0"
                  :text="`${formatMoney(year.unpaid)} 元的股利還沒發放，依發放日計入這一年`"
                >
                  <span class="ml-1 text-2xs text-subtle-foreground">{{
                    year.unpaid === year.dividends ? '待發放' : '含待發放'
                  }}</span>
                </Tooltip>
              </span>
              <span
                role="cell"
                :class="cn('min-w-0 flex-1 text-right', trendClass(year.realized))"
                >{{ formatSignedMoney(year.realized) }}</span
              >
              <span role="cell" class="w-16 shrink-0 text-right">{{
                formatMoney(year.dividends)
              }}</span>
              <Tooltip
                :text="`手續費 ${formatMoney(year.fees)}、證交稅 ${formatMoney(year.taxes)}`"
              >
                <span role="cell" class="w-16 shrink-0 text-right">{{
                  formatMoney(year.fees + year.taxes)
                }}</span>
              </Tooltip>
            </div>
          </div>
          <p v-else :class="tabNote">{{ figuresMissing }}</p>
        </TabsContent>
      </TabsRoot>

      <div class="border-t px-3 py-3">
        <InlineConfirm
          v-if="confirmingDelete"
          :message="deleteQuestion"
          confirm-label="刪除全部紀錄"
          @confirm="removeAll"
          @cancel="cancelDelete"
        />
        <button
          v-else
          ref="deleteButton"
          type="button"
          class="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-danger hover:bg-danger-soft"
          @click="confirmingDelete = true"
        >
          <Trash2 class="size-3.5" />刪除這檔的全部紀錄
        </button>
      </div>
    </template>
  </article>
</template>
