<script setup lang="ts">
import { Search, Trash2, TriangleAlert, X } from '@lucide/vue'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, nextTick, onMounted, ref, watch, useTemplateRef } from 'vue'

import { replayPosition } from '@tickside/core/compute/positions'
import { normalizeQuery, searchDirectory } from '@tickside/core/domain/directory'
import { parseInstrumentId, type InstrumentId } from '@tickside/core/domain/instrument'
import type { PositionRecord } from '@tickside/core/domain/position'
import { MARKETS, taipeiDate } from '@tickside/core/domain/market'
import { venueOf } from '@tickside/core/domain/instrument'
import {
  canHold,
  DEFAULT_HOLDINGS_SETTINGS,
  HoldingsError,
  MAX_NOTE_LENGTH,
} from '@/domain/holdings'
import { useDividendHistory } from '@/queries/company-history'
import { useLocalDirectory } from '@/queries/directory'
import { useKnownNames } from '@/queries/known-names'
import { useQuotes } from '@/queries/quotes'
import { useHoldings } from '@/stores/holdings'
import { cn } from '@/ui/cn'
import { usePageFooterOffset } from '@/ui/page/footer-offset'
import { formatPrice, formatPriceOf } from '@/ui/format'
import PageHeader from '@/ui/page/PageHeader.vue'

import {
  adjustmentEffect,
  adjustmentName,
  adjustmentOf,
  adjustmentProblem,
  cashPerShareFrom,
  ratioFrom,
  ratioText,
} from './adjustment-form'
import { removeTradeWithUndo } from './holding-actions'
import { formatMoney, readableMessage, sharesText, shortDate } from './holdings-view'
import {
  amountFrom,
  cashOf,
  defaultDayTrade,
  defaultFee,
  defaultTax,
  discountText,
  kindOf,
  sameTrade,
  sharesFrom,
  taxRateLabel,
  tradeOf,
  type RecordKind,
} from './trade-form'

/**
 * Records or edits one trade (ADR 0020), as a page like the alert editor: labels on the left,
 * sunken fields, and the trade read back as a sentence above the actions. Shares are typed as 張
 * and 股; the commission and tax start from the rules and the fee settings and stay editable to
 * the broker's statement. A sell on a day with a buy starts as a day trade.
 *
 * The same page records a split or capital reduction (ADR 0020「分割與減資」) as a fourth kind,
 * offered only for an instrument already held (from its page): 每 1 股變成 [4] 股, optionally
 * 每股退還 [ ] 元, read back as what it does to the shares and the average cost.
 */
const props = defineProps<{ id?: InstrumentId; index?: number; side?: 'buy' | 'sell' | 'adjust' }>()
const emit = defineEmits<{ back: []; saved: [id: InstrumentId]; settings: [] }>()

const store = useHoldings()
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const today = computed(() => taipeiDate(now.value))
const settings = computed(() => store.settings.value ?? DEFAULT_HOLDINGS_SETTINGS)
const editing = props.id !== undefined && props.index !== undefined

// The instrument: given, or picked here (a new trade from the holdings list).
const picked = ref<InstrumentId | null>(null)
const instrument = computed(() => props.id ?? picked.value)
const code = computed(() => (instrument.value ? parseInstrumentId(instrument.value).code : ''))
const holding = computed(() => (instrument.value ? store.holdingOf(instrument.value) : undefined))

/** The trade being edited, as stored now. */
const stored = computed(() =>
  editing ? store.holdingOf(props.id!)?.trades[props.index!] : undefined,
)
/** The same, as it was when the form was filled: saving checks it is still the one stored. */
const original = ref<PositionRecord>()
const missing = computed(
  () => editing && store.state.value !== undefined && !original.value && !stored.value,
)

// A split needs a holding: picked on this page (no `id`), the instrument may have none.
const kind = ref<RecordKind>(props.side === 'adjust' && !props.id ? 'buy' : (props.side ?? 'buy'))
const date = ref(today.value)
const lots = ref('')
const odd = ref('')
const price = ref('')
/** `null` while the field follows its default. */
const feeText = ref<string | null>(null)
const taxText = ref<string | null>(null)
const dayTradeSet = ref<boolean | null>(null)
const note = ref('')
const error = ref<string | null>(null)
// A split or capital reduction: new shares per old share, and cash back per old share.
const ratio = ref('')
const cashPerShare = ref('')

// Editing: fill the form once, from the stored trade.
watch(
  stored,
  (trade) => {
    if (original.value || !trade) return
    original.value = trade
    kind.value = kindOf(trade)
    date.value = trade.date
    note.value = trade.note ?? ''
    if (trade.side === 'adjust') {
      ratio.value = ratioText(trade.ratio)
      cashPerShare.value = trade.cashPerShare ? String(trade.cashPerShare) : ''
      return
    }
    lots.value = trade.shares >= 1000 ? String(Math.floor(trade.shares / 1000)) : ''
    odd.value = trade.shares % 1000 ? String(trade.shares % 1000) : ''
    price.value = String(trade.price)
    feeText.value = String(trade.fee)
    taxText.value = String(trade.tax)
    dayTradeSet.value = trade.dayTrade === true
  },
  { immediate: true },
)

// Payouts: a sell of shares from a stock dividend only adds up with them (ADR 0020).
const NONE = 'us:NONE' as InstrumentId // not a Taiwan security: the query stays disabled
const dividends = useDividendHistory(() => instrument.value ?? NONE, today)
/**
 * What the store checks the history against. A failed fetch counts as no payouts: that can only
 * refuse a sell of dividend shares (the message then says so), never let a wrong one through.
 */
const payouts = computed(() =>
  dividends.data.value ? dividends.data.value.payouts : dividends.isError.value ? [] : undefined,
)

// The latest price as a starting point for a new buy or sell, never over what was typed. What
// was filled in is remembered: an opening position's field is its cost per share, not a price, and
// another instrument's price belongs to it, so a filled-in price is taken back then (and filled in
// again for the new instrument or kind); a typed one stays.
const quotes = useQuotes(() => (instrument.value && !editing ? [instrument.value] : []))
const quote = computed(() => (instrument.value ? quotes.data.value[instrument.value] : undefined))
/** The price the form filled in; `null` when the field holds what was typed (or nothing). */
const filledPrice = ref<string | null>(null)
watch(
  [instrument, kind, () => quote.value?.price ?? quote.value?.prevClose] as const,
  ([id, k, last], previous) => {
    const filled = filledPrice.value !== null && price.value === filledPrice.value
    if (filled && (k === 'opening' || (previous && id !== previous[0]))) price.value = ''
    filledPrice.value = null
    if (k !== 'opening' && price.value === '' && last) {
      price.value = String(last)
      filledPrice.value = price.value
    } else if (filled && price.value !== '') {
      filledPrice.value = price.value
    }
  },
  { immediate: true },
)
const known = useKnownNames(() => instrument.value !== null && !quote.value?.name)
const name = computed(() =>
  instrument.value ? (quote.value?.name ?? known.nameOf(instrument.value) ?? code.value) : '',
)

// The figures.
const shares = computed(() => sharesFrom(lots.value, odd.value))
const priceValue = computed(() => amountFrom(price.value))
const sell = computed(() => kind.value === 'sell')
const adjusting = computed(() => kind.value === 'adjust')
/** The trade kind the trade fields follow (a split has none of them; they keep a buy's). */
const tradeKind = computed(() => (kind.value === 'adjust' ? 'buy' : kind.value))
const dayTradeDefault = computed(() =>
  defaultDayTrade(
    holding.value?.trades ?? [],
    date.value,
    shares.value ?? 0,
    editing ? props.index : undefined,
  ),
)
const dayTrade = computed(() => sell.value && (dayTradeSet.value ?? dayTradeDefault.value))
const autoFee = computed(() =>
  shares.value && priceValue.value
    ? defaultFee(tradeKind.value, shares.value, priceValue.value, settings.value.fees)
    : null,
)
const autoTax = computed(() =>
  instrument.value && shares.value && priceValue.value
    ? defaultTax(
        instrument.value,
        tradeKind.value,
        shares.value,
        priceValue.value,
        date.value,
        dayTrade.value,
      )
    : null,
)
const fee = computed(() => (feeText.value === null ? autoFee.value : amountFrom(feeText.value)))
const tax = computed(() => (taxText.value === null ? autoTax.value : amountFrom(taxText.value)))

/** Shares held now (for 全部賣出 on a new sell). */
const heldNow = computed(() =>
  holding.value
    ? replayPosition(holding.value.trades, { payouts: payouts.value ?? [], today: today.value })
        .shares
    : 0,
)
function sellAll() {
  lots.value = heldNow.value >= 1000 ? String(Math.floor(heldNow.value / 1000)) : ''
  odd.value = heldNow.value % 1000 ? String(heldNow.value % 1000) : ''
}

const feeHint = computed(() => {
  const { discount, minFee, minFeeOddLot } = settings.value.fees
  const rate = discount >= 1 ? '不打折' : `${discountText(discount)} 折`
  const minimum = (shares.value ?? 0) > 0 && (shares.value ?? 0) < 1000 ? minFeeOddLot : minFee
  return `0.1425% × ${rate}，最低 ${minimum} 元`
})
const taxHint = computed(() =>
  instrument.value ? `${taxRateLabel(instrument.value, date.value, dayTrade.value)}` : '',
)

/** Why the trade cannot be saved yet, in words; `null` when it can. */
const invalid = computed(() => {
  if (missing.value) return '找不到這筆紀錄，可能已在其他電腦修改或刪除。'
  if (!instrument.value) return '先選擇商品。'
  if (adjusting.value) {
    const problem = adjustmentProblem(ratio.value, cashPerShare.value)
    if (problem) return problem
    if (note.value.trim().length > MAX_NOTE_LENGTH) return `備註最多 ${MAX_NOTE_LENGTH} 字。`
    return null
  }
  if (shares.value === null) return '張數與股數要是整數。'
  if (shares.value === 0) return '還沒有填股數。'
  if (!priceValue.value) return kind.value === 'opening' ? '還沒有填每股成本。' : '還沒有填價格。'
  if (kind.value !== 'opening' && fee.value === null) return '手續費要是 0 以上的數字。'
  if (sell.value && tax.value === null) return '證交稅要是 0 以上的數字。'
  if (note.value.trim().length > MAX_NOTE_LENGTH) return `備註最多 ${MAX_NOTE_LENGTH} 字。`
  return null
})
/** What saving stores: a trade, or a split / capital reduction. */
const trade = computed<PositionRecord | null>(() =>
  invalid.value
    ? null
    : adjusting.value
      ? adjustmentOf({
          date: date.value,
          ratio: ratioFrom(ratio.value)!,
          cashPerShare: cashPerShareFrom(cashPerShare.value)!,
          note: note.value,
        })
      : tradeOf({
          kind: tradeKind.value,
          date: date.value,
          shares: shares.value!,
          price: priceValue.value!,
          fee: fee.value ?? 0,
          tax: tax.value ?? 0,
          dayTrade: dayTrade.value,
          note: note.value,
        }),
)
const waiting = computed(() => instrument.value !== null && payouts.value === undefined)

/** What the adjustment does to the position as recorded; `null` until it can be told. */
const effect = computed(() => {
  const t = trade.value
  if (!t || t.side !== 'adjust' || !payouts.value) return null
  return adjustmentEffect(holding.value?.trades ?? [], t, {
    except: editing ? props.index : undefined,
    payouts: payouts.value,
    cashDividends: settings.value.cashDividends,
  })
})
/** Average cost as the holding page writes it (two decimals). */
const averageText = (cost: number, count: number) => (count > 0 ? formatPrice(cost / count) : '—')

const sentence = computed(() => {
  const t = trade.value
  if (!t) return null
  if (t.side === 'adjust') {
    const what = `${adjustmentName(t)}：每 1 股變成 ${ratioText(t.ratio)} 股${t.cashPerShare ? `，每股退還 ${t.cashPerShare} 元` : ''}`
    const e = effect.value
    if (!e) return what
    if (e.state === 'unknown') return `${what}。這一天以前的紀錄對不上，算不出套用後的股數`
    if (e.state === 'none') {
      return `${what}。${shortDate(t.date, today.value)} 時沒有持股，這筆不會改變部位`
    }
    const change = `${sharesText(e.sharesBefore)} → ${sharesText(e.sharesAfter)}`
    const average = `平均成本 ${averageText(e.costBefore, e.sharesBefore)} → ${averageText(e.costAfter, e.sharesAfter)}`
    const cash = e.cashReturned > 0 ? `，退還 ${formatMoney(e.cashReturned)} 元` : ''
    return `${what}。${change}，${average}${cash}`
  }
  const what = `${name.value} ${sharesText(t.shares)}`
  const each = formatPriceOf(instrument.value!, t.price)
  if (t.opening) return `期初部位：${what}，每股成本 ${each}，成本共 ${formatMoney(cashOf(t))} 元`
  if (t.side === 'buy') {
    return `買進 ${what}，每股 ${each}，手續費 ${formatMoney(t.fee)} 元，共付 ${formatMoney(cashOf(t))} 元`
  }
  return `賣出 ${what}${t.dayTrade ? '（當沖）' : ''}，每股 ${each}，手續費 ${formatMoney(t.fee)}、證交稅 ${formatMoney(t.tax)} 元，實收 ${formatMoney(cashOf(t))} 元`
})

// Any edit clears the last refusal: it was about what was there.
watch(
  [kind, date, lots, odd, price, feeText, taxText, dayTradeSet, note, picked, ratio, cashPerShare],
  () => {
    error.value = null
  },
)
/**
 * Picking another kind starts the amounts it changes from their defaults: an opening position has
 * no fee, and only a sell has tax. (Not a watcher: filling the form from a stored sell sets the
 * kind too, and must keep the stored amounts.)
 */
function setKind(next: RecordKind) {
  const previous = kind.value
  if (next === previous) return
  kind.value = next
  if (next === 'opening' || previous === 'opening') feeText.value = null
  if (next === 'sell' || previous === 'sell') taxText.value = null
}

function save() {
  const t = trade.value
  const id = instrument.value
  if (!t || !id || payouts.value === undefined) return
  const context = { today: today.value, payouts: payouts.value }
  try {
    if (editing) {
      if (!sameTrade(stored.value, original.value)) {
        error.value = '這筆紀錄已在其他地方修改，請返回後重新開啟。'
        return
      }
      store.updateTrade(id, props.index!, t, context)
    } else {
      store.addTrade(id, t, context)
    }
  } catch (caught) {
    if (!(caught instanceof HoldingsError)) throw caught
    const message = readableMessage(caught.message, today.value)
    error.value =
      dividends.isError.value && caught.message.includes('只持有')
        ? `${message}。除權息資料沒取到，配股的股數還沒算進去，稍後再試。`
        : message
    return
  }
  emit('saved', id)
}

function remove() {
  const id = props.id
  if (!editing || !id || payouts.value === undefined) return
  if (!sameTrade(stored.value, original.value)) {
    error.value = '這筆紀錄已在其他地方修改，請返回後重新開啟。'
    return
  }
  if (
    removeTradeWithUndo(store, id, props.index!, { today: today.value, payouts: payouts.value })
  ) {
    emit('back')
  }
}

// Picking the instrument (a new trade from the list): Taiwan stocks and ETFs only.
const term = ref('')
const searching = computed(() => normalizeQuery(term.value).length > 0)
const directory = useLocalDirectory(searching)
const results = computed(() =>
  searching.value
    ? searchDirectory(directory.data.value ?? [], term.value, 30)
        .filter((entry) => canHold(entry.id))
        .slice(0, 6)
    : [],
)
const searchInput = ref<HTMLInputElement>()
const lotsInput = ref<HTMLInputElement>()
function pick(id: InstrumentId) {
  picked.value = id
  term.value = ''
  void nextTick(() => lotsInput.value?.focus())
}
async function unpick() {
  picked.value = null
  await nextTick()
  searchInput.value?.focus()
}
function onSearchEscape(event: KeyboardEvent) {
  if (!term.value) return
  event.preventDefault()
  term.value = ''
}

const ratioInput = ref<HTMLInputElement>()
onMounted(() => {
  if (adjusting.value) ratioInput.value?.focus()
  else if (instrument.value) lotsInput.value?.focus()
  else searchInput.value?.focus()
})

const TRADE_KINDS: { id: RecordKind; label: string }[] = [
  { id: 'buy', label: '買進' },
  { id: 'sell', label: '賣出' },
  { id: 'opening', label: '期初部位' },
]
const ADJUST_KIND = { id: 'adjust', label: '分割／減資' } as const
/**
 * The kinds offered. A split is offered for a held instrument only (from its page), and a stored
 * record stays what it is: a trade does not turn into a split or back (edit it, or delete it and
 * record the other).
 */
const kinds = computed(() => {
  if (editing) return original.value?.side === 'adjust' ? [ADJUST_KIND] : TRADE_KINDS
  return props.id ? [...TRADE_KINDS, ADJUST_KIND] : TRADE_KINDS
})
const title = computed(() => {
  if (adjusting.value) return editing ? '編輯分割／減資' : '記一筆分割／減資'
  return editing ? '編輯交易' : '記一筆交易'
})

const label = 'flex h-8 items-center text-xs text-muted-foreground'
const hint = 'text-2xs text-subtle-foreground'
const field =
  'flex h-8 items-center gap-1 rounded-md border border-transparent bg-surface-sunken px-2.5 focus-within:border-ring focus-within:bg-surface'
const input =
  'h-full min-w-0 flex-1 bg-transparent text-right text-sm outline-none placeholder:text-subtle-foreground'
const unit = 'text-xs text-muted-foreground'
const linkButton =
  'rounded-sm text-2xs text-muted-foreground underline underline-offset-2 hover:text-foreground'
const segment = (active: boolean) =>
  cn(
    'h-6 rounded-md px-2.5 text-xs transition-colors',
    active
      ? 'bg-accent font-medium text-foreground'
      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
  )

// The toast floats above the action bar rather than over its buttons.
usePageFooterOffset(useTemplateRef<HTMLElement>('actionBar'))
</script>

<template>
  <article class="flex min-h-full flex-col">
    <!-- pt-2: the search bar is folded away here, as on the alert editor. -->
    <PageHeader class="pt-2" :title="title" @back="emit('back')">
      <template v-if="instrument" #subtitle>{{ name }} {{ code }}</template>
    </PageHeader>

    <form class="flex flex-1 flex-col" @submit.prevent="save">
      <div
        class="grid flex-1 grid-cols-[3.5rem_minmax(0,1fr)] content-start gap-x-3 gap-y-4 border-t px-3 pt-4 pb-6"
      >
        <!-- 商品 -->
        <span :class="label">商品</span>
        <div class="min-w-0">
          <div v-if="instrument" class="flex h-8 items-center gap-2">
            <span class="truncate text-sm font-medium">{{ name }}</span>
            <span class="text-2xs text-subtle-foreground"
              >{{ code }} · {{ MARKETS[venueOf(instrument)].label }}</span
            >
            <button
              v-if="!props.id"
              type="button"
              aria-label="換一檔"
              title="換一檔"
              class="grid size-6 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground"
              @click="unpick"
            >
              <X class="size-3.5" />
            </button>
          </div>
          <template v-else>
            <label :class="cn(field, 'gap-2')">
              <Search class="size-3.5 shrink-0 text-subtle-foreground" />
              <input
                ref="searchInput"
                v-model="term"
                type="text"
                class="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-subtle-foreground"
                placeholder="代號或名稱（台股的股票與 ETF）"
                aria-label="選擇商品"
                @keydown.enter.prevent="results[0] && pick(results[0].id)"
                @keydown.esc="onSearchEscape"
              />
            </label>
            <p
              v-if="searching && results.length === 0"
              class="px-1 pt-1.5 text-2xs text-subtle-foreground"
              role="status"
            >
              {{
                directory.isFetching.value
                  ? '搜尋中…'
                  : directory.isError.value
                    ? '無法取得證券清單，稍後再試'
                    : `找不到「${term.trim()}」；庫存只記台股的股票與 ETF`
              }}
            </p>
            <ul v-if="results.length > 0" class="mt-1 rounded-md border p-1" aria-label="搜尋結果">
              <li v-for="entry in results" :key="entry.id">
                <button
                  type="button"
                  class="flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent"
                  @mousedown.prevent
                  @click="pick(entry.id)"
                >
                  <span class="w-14 shrink-0 font-medium">{{ entry.code }}</span>
                  <span class="min-w-0 flex-1 truncate">{{ entry.name }}</span>
                  <span class="text-2xs text-subtle-foreground">{{
                    MARKETS[venueOf(entry.id)].label
                  }}</span>
                </button>
              </li>
            </ul>
          </template>
        </div>

        <!-- 類型 (a stored split stays one: nothing to pick) -->
        <template v-if="kinds.length > 1">
          <span :class="label">類型</span>
          <div class="min-w-0 space-y-1.5">
            <div class="flex flex-wrap gap-1 pt-1" role="radiogroup" aria-label="類型">
              <button
                v-for="k in kinds"
                :key="k.id"
                type="button"
                role="radio"
                :aria-checked="kind === k.id"
                :class="segment(kind === k.id)"
                @click="setKind(k.id)"
              >
                {{ k.label }}
              </button>
            </div>
            <p v-if="kind === 'opening'" :class="hint">
              已經持有的股票：輸入股數與券商的成本均價（含買進手續費），不必補記過去的每一筆。之前的除權息不再計入。
            </p>
            <p v-else-if="adjusting" :class="hint">
              股票分割、減資或面額變更後記一筆，之前買的股數與成本才會換算成新股。
            </p>
          </div>
        </template>

        <!-- 日期 -->
        <span :class="label">日期</span>
        <div class="min-w-0">
          <label :class="cn(field, 'w-40')">
            <input
              v-model="date"
              type="date"
              :max="today"
              required
              aria-label="日期"
              class="h-full min-w-0 flex-1 bg-transparent text-sm scheme-light outline-none dark:scheme-dark"
            />
          </label>
          <p v-if="adjusting" :class="cn(hint, 'mt-1.5')">
            新股開始交易的第一天；這一天以後的買賣都用新的股數記
          </p>
        </div>

        <template v-if="adjusting">
          <!-- 股數：每 1 股變成幾股 -->
          <span :class="label">股數</span>
          <div class="min-w-0 space-y-1.5">
            <div class="flex flex-wrap items-center gap-1.5 text-xs">
              <span>每 1 股變成</span>
              <label :class="cn(field, 'w-24')">
                <input
                  ref="ratioInput"
                  v-model="ratio"
                  type="text"
                  inputmode="decimal"
                  aria-label="每 1 股變成幾股"
                  :class="input"
                />
                <span :class="unit">股</span>
              </label>
            </div>
            <p :class="hint">一拆四填 4；減資 15% 填 0.85（每 1 股剩 0.85 股）</p>
          </div>

          <!-- 退還：現金減資 -->
          <span :class="label">退還</span>
          <div class="min-w-0 space-y-1.5">
            <div class="flex flex-wrap items-center gap-1.5 text-xs">
              <span>每股</span>
              <label :class="cn(field, 'w-28')">
                <input
                  v-model="cashPerShare"
                  type="text"
                  inputmode="decimal"
                  aria-label="每股退還的現金"
                  placeholder="選填"
                  :class="input"
                />
                <span :class="unit">元</span>
              </label>
            </div>
            <p :class="hint">現金減資才填：每股（舊股）退還的金額，會從成本扣掉</p>
          </div>
        </template>

        <template v-else>
          <!-- 股數 -->
          <span :class="label">股數</span>
          <div class="min-w-0 space-y-1.5">
            <div class="flex flex-wrap items-center gap-1.5">
              <label :class="cn(field, 'w-24')">
                <input
                  ref="lotsInput"
                  v-model="lots"
                  type="text"
                  inputmode="numeric"
                  placeholder="0"
                  aria-label="張數"
                  class="h-full min-w-0 flex-1 bg-transparent text-right text-sm outline-none placeholder:text-subtle-foreground"
                />
                <span :class="unit">張</span>
              </label>
              <label :class="cn(field, 'w-24')">
                <input
                  v-model="odd"
                  type="text"
                  inputmode="numeric"
                  placeholder="0"
                  aria-label="零股股數"
                  :class="input"
                />
                <span :class="unit">股</span>
              </label>
            </div>
            <p :class="cn(hint, 'flex flex-wrap gap-x-2')">
              <span>{{
                shares
                  ? `共 ${shares.toLocaleString('en-US')} 股`
                  : '1 張 = 1,000 股；零股填在「股」'
              }}</span>
              <template v-if="sell && !editing && heldNow > 0">
                <span>目前持有 {{ sharesText(heldNow) }}</span>
                <button type="button" :class="linkButton" @click="sellAll">全部賣出</button>
              </template>
            </p>
          </div>

          <!-- 價格 -->
          <span :class="label">{{ kind === 'opening' ? '成本' : '價格' }}</span>
          <div class="min-w-0 space-y-1.5">
            <label :class="cn(field, 'w-32')">
              <input
                v-model="price"
                type="text"
                inputmode="decimal"
                :aria-label="kind === 'opening' ? '每股成本' : '每股成交價'"
                :class="input"
              />
              <span :class="unit">元</span>
            </label>
            <p :class="hint">
              {{ kind === 'opening' ? '每股成本，含買進手續費' : '每股成交價' }}
            </p>
          </div>

          <!-- 手續費 -->
          <template v-if="kind !== 'opening'">
            <span :class="label">手續費</span>
            <div class="min-w-0 space-y-1.5">
              <label :class="cn(field, 'w-32')">
                <input
                  :value="feeText ?? autoFee ?? ''"
                  type="text"
                  inputmode="numeric"
                  aria-label="手續費"
                  :class="input"
                  @input="feeText = ($event.target as HTMLInputElement).value"
                />
                <span :class="unit">元</span>
              </label>
              <p :class="cn(hint, 'flex flex-wrap gap-x-2')">
                <template v-if="feeText === null || Number(feeText) === autoFee">
                  <span>{{ feeHint }}</span>
                  <button type="button" :class="linkButton" @click="emit('settings')">
                    手續費設定
                  </button>
                </template>
                <template v-else>
                  <span>已改成對帳單的金額</span>
                  <button
                    v-if="autoFee !== null"
                    type="button"
                    :class="linkButton"
                    @click="feeText = null"
                  >
                    改回預設 {{ formatMoney(autoFee) }} 元
                  </button>
                </template>
              </p>
            </div>
          </template>

          <!-- 證交稅、當沖 -->
          <template v-if="sell">
            <span :class="label">證交稅</span>
            <div class="min-w-0 space-y-1.5">
              <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <label :class="cn(field, 'w-32')">
                  <input
                    :value="taxText ?? autoTax ?? ''"
                    type="text"
                    inputmode="numeric"
                    aria-label="證交稅"
                    :class="input"
                    @input="taxText = ($event.target as HTMLInputElement).value"
                  />
                  <span :class="unit">元</span>
                </label>
                <label class="flex h-8 items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    :checked="dayTrade"
                    class="size-3.5 accent-primary scheme-light dark:scheme-dark"
                    @change="dayTradeSet = ($event.target as HTMLInputElement).checked"
                  />
                  現股當沖
                </label>
              </div>
              <p :class="cn(hint, 'flex flex-wrap gap-x-2')">
                <template v-if="taxText === null || Number(taxText) === autoTax">
                  <span>
                    稅率 {{ taxHint
                    }}<template v-if="dayTradeSet === null && dayTradeDefault">
                      · 同一天有買進，預設為當沖</template
                    >
                  </span>
                </template>
                <template v-else>
                  <span>已改成對帳單的金額</span>
                  <button
                    v-if="autoTax !== null"
                    type="button"
                    :class="linkButton"
                    @click="taxText = null"
                  >
                    改回預設 {{ formatMoney(autoTax) }} 元
                  </button>
                </template>
              </p>
            </div>
          </template>
        </template>

        <!-- 備註 -->
        <span :class="label">備註</span>
        <div class="min-w-0 space-y-1.5">
          <label :class="field">
            <input
              v-model="note"
              type="text"
              :maxlength="MAX_NOTE_LENGTH"
              aria-label="備註"
              placeholder="選填"
              class="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-subtle-foreground"
            />
            <span v-if="note.length > MAX_NOTE_LENGTH - 10" class="text-2xs text-subtle-foreground">
              {{ note.length }}/{{ MAX_NOTE_LENGTH }}
            </span>
          </label>
        </div>
      </div>

      <div ref="actionBar" class="sticky bottom-0 space-y-2 border-t bg-background px-3 py-2">
        <p v-if="error" class="flex items-start gap-1 text-xs text-foreground" role="alert">
          <TriangleAlert class="mt-0.5 size-3 shrink-0 text-warning" aria-hidden="true" />
          {{ error }}
        </p>
        <p v-else class="text-xs text-muted-foreground" aria-live="polite">
          {{ sentence ?? invalid }}
          <template v-if="!invalid && waiting">（正在取得除權息資料…）</template>
        </p>
        <div class="flex items-center gap-2">
          <button
            v-if="editing && !missing"
            type="button"
            :disabled="waiting"
            class="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs text-danger hover:bg-danger-soft disabled:opacity-50"
            @click="remove"
          >
            <Trash2 class="size-3.5" />刪除
          </button>
          <span class="flex-1" />
          <button
            type="button"
            class="h-8 rounded-md px-3 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            @click="emit('back')"
          >
            取消
          </button>
          <button
            type="submit"
            :disabled="!trade || waiting"
            class="h-8 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {{ editing ? '儲存' : '記下' }}
          </button>
        </div>
      </div>
    </form>
  </article>
</template>
