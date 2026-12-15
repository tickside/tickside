<script setup lang="ts">
import { ChevronRight, Plus, Trash2, TriangleAlert } from '@lucide/vue'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed } from 'vue'

import { replayPosition, yearTotals } from '@tickside/core/compute/positions'
import { parseInstrumentId, type InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import { DEFAULT_HOLDINGS_SETTINGS } from '@/domain/holdings'
import { describeFailure } from '@/queries/errors'
import { useDividendHistory } from '@/queries/company-history'
import { useKnownNames } from '@/queries/known-names'
import { useQuotes } from '@/queries/quotes'
import { useHoldings } from '@/stores/holdings'
import { cn } from '@/ui/cn'
import { formatPercent, formatPrice, formatPriceOf, trendClass } from '@/ui/format'
import Skeleton from '@/ui/loading/Skeleton.vue'
import PageHeader from '@/ui/page/PageHeader.vue'

import { removeHoldingWithUndo } from './holding-actions'
import {
  dayLabel,
  daysBetween,
  dividendSums,
  formatMoney,
  formatSignedMoney,
  positionRow,
  priceForReturn,
  sharesText,
  shortDate,
} from './holdings-view'
import { stopsUnavailableReason } from './stop-alerts'
import StopAlertsSection from './StopAlertsSection.vue'
import { cashOf, kindOf } from './trade-form'

/**
 * One holding (ADR 0020): the position and its figures, the stop alerts, every trade (a row opens
 * it for editing), the dividends worked out from the payouts, and the year sums. Its quote polls
 * only while it is held and this page is open.
 */
const props = defineProps<{ id: InstrumentId }>()
const emit = defineEmits<{
  back: []
  record: [side: 'buy' | 'sell']
  edit: [index: number]
  editAlert: [alertId: string]
  openInstrument: []
}>()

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

const subtitle = computed(() => {
  if (!ledger.value) return code
  if (!held.value && !ledger.value.oversold) return `${code} · 已結清`
  const days = ledger.value.openedOn ? daysBetween(ledger.value.openedOn, today.value) : null
  return `${code} · ${sharesText(ledger.value.shares)}${days !== null ? ` · 持有 ${days} 天` : ''}`
})

interface Stat {
  label: string
  value: string
  tone?: string
  note?: string
  hint?: string
}
const stats = computed<Stat[]>(() => {
  const r = row.value
  if (!r || !ok.value) return []
  const l = r.ledger
  const v = r.value
  const received = dividendSums(l)
  const common: Stat[] = [
    {
      label: '已實現',
      value: formatSignedMoney(r.realized),
      tone: trendClass(r.realized),
      hint: '每筆賣出：成交金額 − 手續費 − 證交稅 − 平均成本 × 股數，加總',
    },
    {
      label: '股利',
      value: formatMoney(received.income),
      note: '預估',
      hint: '依除權息資料與持股推算的現金股利合計，未扣二代健保補充保費與匯費；和年度彙總同一個數字',
    },
    // Cash dividends set to lower the cost: not income, already off the cost (and in the gains).
    ...(received.reducedCost > 0
      ? [
          {
            label: '攤低成本',
            value: formatMoney(received.reducedCost),
            note: '預估',
            hint: '設定為「現金股利攤低成本」的股利：已從成本扣掉，不算進上面的股利',
          },
        ]
      : []),
  ]
  if (!held.value) return [...common, { label: '交易', value: `${r.trades.length} 筆` }]
  // The lowest price on a tick at which selling breaks even.
  const breakEven = priceForReturn(props.id, l, 0, settings.value, today.value, 'up')
  return [
    { label: '市值', value: formatMoney(v?.marketValue) },
    { label: '成本', value: formatMoney(l.cost), hint: '持有股數的成本，含買進手續費' },
    {
      label: '未實現',
      value: formatSignedMoney(v?.unrealized),
      tone: trendClass(v?.unrealized),
      hint: '市值扣掉預估的賣出手續費與證交稅，再減去成本；停損停利提醒用的是同一個數字',
    },
    {
      label: '報酬率',
      value: formatPercent(v?.return),
      tone: trendClass(v?.return),
      hint: '未實現 ÷ 成本',
    },
    {
      label:
        dayLabel(r.session, today.value) === '今日'
          ? '今日損益'
          : `${dayLabel(r.session, today.value)} 損益`,
      value: formatSignedMoney(r.day),
      tone: trendClass(r.day),
      hint: '和昨收比：昨天以前持有的股數依昨收，當天的買賣依成交價，扣手續費與稅',
    },
    {
      label: '現價',
      value: r.price === null ? '—' : formatPriceOf(props.id, r.price),
      tone: trendClass(r.changeRatio),
    },
    { label: '平均成本', value: formatPrice(l.averageCost), hint: '移動平均，含買進手續費' },
    {
      label: '兩平價',
      value: breakEven === null ? '—' : formatPriceOf(props.id, breakEven),
      hint: '賣出後扣手續費與證交稅不賠的最低價（對齊升降單位）',
    },
    {
      label: '賣出稅費',
      value: v ? formatMoney(v.sellFee + v.sellTax) : '—',
      hint: v
        ? `現在全部賣出的預估：手續費 ${formatMoney(v.sellFee)}、證交稅 ${formatMoney(v.sellTax)}`
        : undefined,
    },
    ...common,
  ]
})

/** Newest first; each keeps its index in the stored history (what the editor edits). */
const trades = computed(() => {
  const r = row.value
  if (!r) return []
  const gains = new Map(r.ledger.sales.map((sale) => [sale.index, sale.gain]))
  return r.trades
    .map((trade, index) => ({
      trade,
      index,
      kind: kindOf(trade),
      gain: r.state === 'ok' ? gains.get(index) : undefined,
      oversold: r.ledger.oversold?.index === index,
    }))
    .toReversed()
})
const KIND_LABEL = { buy: '買進', sell: '賣出', opening: '期初' } as const

const receipts = computed(() => (ok.value ? (ledger.value?.dividends ?? []).toReversed() : []))
const years = computed(() =>
  row.value && ok.value ? yearTotals(row.value.trades, row.value.ledger) : [],
)

const mismatchNote = computed(() => {
  const oversold = row.value?.state === 'mismatch' ? row.value.ledger.oversold : null
  if (!oversold) return null
  return `${shortDate(oversold.date, today.value)} 賣出 ${oversold.selling.toLocaleString('en-US')} 股，但當時只持有 ${oversold.held.toLocaleString('en-US')} 股。可能是除權息資料缺了配股，或這筆交易的股數有誤。`
})

function removeAll() {
  removeHoldingWithUndo(store, props.id, name.value)
  emit('back')
}

const heading = 'flex h-8 items-center gap-1 px-3 text-2xs font-medium text-muted-foreground'
const headingButton =
  'inline-flex h-6 items-center gap-1 rounded-md px-2 font-normal text-subtle-foreground hover:bg-accent hover:text-foreground'
</script>

<template>
  <article>
    <PageHeader :title="name" @back="emit('back')">
      <template #subtitle>{{ subtitle }}</template>
      <button
        type="button"
        class="inline-flex h-6 shrink-0 items-center gap-0.5 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
        title="報價、K 線與籌碼"
        @click="emit('openInstrument')"
      >
        詳情<ChevronRight class="size-3" />
      </button>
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
      <!-- The position. -->
      <section aria-labelledby="holding-position" class="@container border-t">
        <h2 id="holding-position" :class="heading">
          <span class="flex-1">部位</span>
          <span class="font-normal text-subtle-foreground">金額單位：元</span>
        </h2>
        <div class="px-3 pb-3">
          <div
            v-if="row?.state === 'pending'"
            class="grid grid-cols-2 gap-x-6 gap-y-2 @[30rem]:grid-cols-4"
            role="status"
            aria-label="計算中"
          >
            <div v-for="n in 8" :key="n" class="flex justify-between gap-2">
              <Skeleton class="h-3 w-12" /><Skeleton class="h-3 w-14" />
            </div>
          </div>
          <div v-else-if="row?.state === 'unavailable'" role="alert" class="space-y-1 text-xs">
            <p class="flex items-start gap-1">
              <TriangleAlert class="mt-0.5 size-3 shrink-0 text-warning" aria-hidden="true" />
              股利資料沒取到，暫時無法計算這檔的成本與損益（配股會改變股數）。
            </p>
            <p class="pl-4 text-2xs text-muted-foreground">
              {{ describeFailure(dividends.error.value) }}
              <button
                type="button"
                class="ml-1 rounded-sm text-foreground underline underline-offset-2"
                @click="dividends.refetch()"
              >
                重試
              </button>
            </p>
          </div>
          <p v-else-if="mismatchNote" role="alert" class="flex items-start gap-1 text-xs">
            <TriangleAlert class="mt-0.5 size-3 shrink-0 text-warning" aria-hidden="true" />
            <span>交易紀錄對不上：{{ mismatchNote }}</span>
          </p>
          <dl
            v-else
            class="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs @[30rem]:grid-cols-4 @[30rem]:gap-x-4"
          >
            <div
              v-for="stat in stats"
              :key="stat.label"
              class="flex justify-between gap-2"
              :title="stat.hint"
            >
              <dt class="truncate text-muted-foreground">{{ stat.label }}</dt>
              <dd :class="cn('shrink-0', stat.tone)">
                <Skeleton
                  v-if="stat.value === '—' && held && quotes.isLoading.value"
                  class="h-3 w-12"
                />
                <template v-else>{{ stat.value }}</template>
                <span
                  v-if="stat.note"
                  :class="cn('ml-1 text-2xs', stat.tone ?? 'text-subtle-foreground')"
                  >{{ stat.note }}</span
                >
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <StopAlertsSection
        :instrument-id="id"
        :position="ok && held && ledger ? { shares: ledger.shares, cost: ledger.cost } : null"
        :unavailable="stopsUnavailableReason(row?.state ?? null, held)"
        :settings="settings"
        :today="today"
        @edit="emit('editAlert', $event)"
      />

      <!-- Trades, newest first. -->
      <section aria-labelledby="holding-trades" class="border-t">
        <h2 id="holding-trades" :class="heading">
          <span class="flex-1">交易紀錄 {{ holding.trades.length }} 筆</span>
          <button type="button" :class="headingButton" @click="emit('record', 'buy')">
            <Plus class="size-3.5" />買進
          </button>
          <button v-if="held" type="button" :class="headingButton" @click="emit('record', 'sell')">
            <Plus class="size-3.5" />賣出
          </button>
        </h2>
        <ul class="divide-y border-t">
          <li v-for="item in trades" :key="item.index">
            <button
              type="button"
              class="grid w-full grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-x-2 px-3 py-1.5 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-offset-[-2px]"
              :aria-label="`編輯 ${shortDate(item.trade.date, today)} ${KIND_LABEL[item.kind]} ${sharesText(item.trade.shares)}`"
              @click="emit('edit', item.index)"
            >
              <span class="text-xs">{{ shortDate(item.trade.date, today) }}</span>
              <span class="min-w-0 truncate text-xs">
                <span class="font-medium">{{ KIND_LABEL[item.kind] }}</span>
                {{ sharesText(item.trade.shares) }}
                <span class="text-muted-foreground"
                  >× {{ formatPriceOf(id, item.trade.price) }}</span
                >
              </span>
              <span class="text-right text-xs">{{ formatMoney(cashOf(item.trade)) }}</span>

              <span class="text-2xs text-subtle-foreground">{{
                item.trade.dayTrade ? '當沖' : ''
              }}</span>
              <span class="min-w-0 truncate text-2xs text-subtle-foreground">
                <template v-if="item.kind === 'opening'">每股成本，含手續費</template>
                <template v-else>
                  手續費 {{ formatMoney(item.trade.fee)
                  }}<template v-if="item.kind === 'sell'">
                    · 稅 {{ formatMoney(item.trade.tax) }}</template
                  >
                </template>
                <template v-if="item.trade.note"> · {{ item.trade.note }}</template>
              </span>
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
                  item.kind === 'sell' ? '實收' : item.kind === 'buy' ? '付出' : '成本'
                }}</template>
              </span>
            </button>
          </li>
        </ul>
      </section>

      <!-- Dividends worked out from the payouts and the shares held. -->
      <section
        v-if="ok && receipts.length > 0"
        aria-labelledby="holding-dividends"
        class="border-t"
      >
        <h2 id="holding-dividends" :class="heading">
          <span class="flex-1">股利</span>
          <span
            class="font-normal text-subtle-foreground"
            title="依除權息資料與除權息前一天的持股推算，未扣二代健保補充保費與匯費"
          >
            預估 · 未扣補充保費與匯費
          </span>
        </h2>
        <ul class="divide-y border-t">
          <li
            v-for="receipt in receipts"
            :key="`${receipt.kind}:${receipt.exDate}`"
            class="grid grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-x-2 px-3 py-1.5"
          >
            <span class="text-xs">{{ shortDate(receipt.exDate, today) }}</span>
            <span class="min-w-0 truncate text-xs">
              {{ receipt.kind === 'cash' ? '現金' : '股票' }}
              <span class="text-muted-foreground"
                >每股 {{ receipt.perShare }} 元 ×
                {{ receipt.sharesHeld.toLocaleString('en-US') }} 股</span
              >
            </span>
            <span class="text-right text-xs">
              {{
                receipt.kind === 'cash'
                  ? `${formatMoney(receipt.amount)} 元`
                  : `${receipt.shares.toLocaleString('en-US')} 股`
              }}
            </span>
            <span class="text-2xs text-subtle-foreground">{{
              receipt.kind === 'cash' ? '除息' : '除權'
            }}</span>
            <span class="min-w-0 truncate text-2xs text-subtle-foreground">
              {{ receipt.payDate ? `${shortDate(receipt.payDate, today)} 發放` : '發放日未公布' }}
              <template v-if="receipt.kind === 'cash' && receipt.reducedCost > 0">
                · 攤低成本 {{ formatMoney(receipt.reducedCost) }}</template
              >
              <template v-if="receipt.kind === 'stock'"> · 零成本加進部位</template>
            </span>
            <span />
          </li>
        </ul>
      </section>

      <!-- Year sums: realized gains, dividends, and what trading cost. -->
      <section v-if="years.length > 0" aria-labelledby="holding-years" class="border-t">
        <h2 id="holding-years" :class="heading">年度彙總</h2>
        <div role="table" aria-labelledby="holding-years">
          <div
            role="row"
            class="flex h-6 items-center gap-2 border-y px-3 text-2xs text-subtle-foreground"
          >
            <span role="columnheader" class="min-w-0 flex-1">年度（元）</span>
            <span role="columnheader" class="w-20 shrink-0 text-right">已實現</span>
            <span
              role="columnheader"
              class="w-16 shrink-0 text-right"
              title="現金股利，依發放日；預估"
              >股利</span
            >
            <span role="columnheader" class="w-16 shrink-0 text-right">手續費與稅</span>
          </div>
          <div
            v-for="year in years"
            :key="year.year"
            role="row"
            class="flex h-7 items-center gap-2 border-b px-3 text-xs last:border-b-0"
          >
            <span role="cell" class="min-w-0 flex-1">{{ year.year }}</span>
            <span role="cell" :class="cn('w-20 shrink-0 text-right', trendClass(year.realized))">{{
              formatSignedMoney(year.realized)
            }}</span>
            <span role="cell" class="w-16 shrink-0 text-right">{{
              formatMoney(year.dividends)
            }}</span>
            <span
              role="cell"
              class="w-16 shrink-0 text-right"
              :title="`手續費 ${formatMoney(year.fees)}、證交稅 ${formatMoney(year.taxes)}`"
              >{{ formatMoney(year.fees + year.taxes) }}</span
            >
          </div>
        </div>
      </section>

      <div class="border-t px-3 py-3">
        <button
          type="button"
          class="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-danger hover:bg-danger-soft"
          @click="removeAll"
        >
          <Trash2 class="size-3.5" />刪除這檔的全部紀錄
        </button>
      </div>
    </template>
  </article>
</template>
