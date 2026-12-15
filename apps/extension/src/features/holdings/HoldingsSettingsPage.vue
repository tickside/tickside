<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'
import { computed, ref, watch } from 'vue'

import type { CashDividendMode } from '@tickside/core/domain/position'
import { commission } from '@tickside/core/domain/tw-trading-costs'
import { DEFAULT_HOLDINGS_SETTINGS, HoldingsError, type HoldingsSettings } from '@/domain/holdings'
import { useHoldings } from '@/stores/holdings'
import { cn } from '@/ui/cn'
import PageHeader from '@/ui/page/PageHeader.vue'

import { formatMoney } from './holdings-view'
import { amountFrom, discountFrom, discountText } from './trade-form'

/**
 * The broker's commission schedule and how cash dividends count (ADR 0020), synced with the
 * holdings. A valid field applies as it is typed; recorded trades keep their own amounts.
 */
const emit = defineEmits<{ back: [] }>()

const store = useHoldings()
const current = computed(() => store.settings.value ?? DEFAULT_HOLDINGS_SETTINGS)

const discount = ref('')
const minFee = ref('')
const minFeeOddLot = ref('')
// Filled from what is stored, and again when another device changes it (not while typing here).
const fill = (settings: HoldingsSettings) => {
  discount.value = discountText(settings.fees.discount)
  minFee.value = String(settings.fees.minFee)
  minFeeOddLot.value = String(settings.fees.minFeeOddLot)
}
let editing = false
watch(current, (settings) => !editing && fill(settings), { immediate: true })

const error = ref<string | null>(null)
const parsed = computed(() => ({
  discount: discountFrom(discount.value),
  minFee: amountFrom(minFee.value),
  minFeeOddLot: amountFrom(minFeeOddLot.value),
}))
/** Each field's problem, shown right under it; `null` when it reads. */
const problems = computed(() => ({
  discount:
    parsed.value.discount === null ? '折數要在 0 到 10 之間，例如 2.8；不打折就留空。' : null,
  minFee: parsed.value.minFee === null ? '最低手續費要是 0 以上的數字。' : null,
  minFeeOddLot: parsed.value.minFeeOddLot === null ? '最低手續費要是 0 以上的數字。' : null,
}))
const invalid = computed(() => Object.values(problems.value).some((problem) => problem !== null))

function apply(change: Partial<HoldingsSettings>) {
  if (store.state.value === undefined) return
  try {
    store.setSettings({ ...current.value, ...change })
    error.value = null
  } catch (caught) {
    if (!(caught instanceof HoldingsError)) throw caught
    error.value = caught.message
  }
}
function onFeeInput() {
  editing = true
  if (invalid.value) return
  const { discount: d, minFee: m, minFeeOddLot: o } = parsed.value
  apply({ fees: { discount: d!, minFee: m!, minFeeOddLot: o! } })
}
function onBlur() {
  editing = false
  if (!invalid.value) fill(current.value)
}

/** What the schedule comes to, so a typo shows: one board lot at 600 and 100 shares at 50. */
const examples = computed(() => {
  const fees = current.value.fees
  return [
    { text: '買進 1 張、每股 600 元', fee: commission(600_000, 1000, fees) },
    { text: '買進 100 股、每股 50 元', fee: commission(5_000, 100, fees) },
  ]
})

const MODES: { id: CashDividendMode; label: string; hint: string }[] = [
  {
    id: 'income',
    label: '另計股利收入',
    hint: '平均成本不變，現金股利另外記成股利收入，計入年度的股利。',
  },
  {
    id: 'reduce-cost',
    label: '攤低成本',
    hint: '現金股利從成本扣掉，平均成本跟著降低；年度的股利只算沒有攤進成本的部分。',
  },
]

const heading = 'flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground'
const label = 'flex h-8 items-center text-xs text-muted-foreground'
const field =
  'flex h-8 w-28 items-center gap-1 rounded-md border border-transparent bg-surface-sunken px-2.5 focus-within:border-ring focus-within:bg-surface'
const input =
  'h-full min-w-0 flex-1 bg-transparent text-right text-sm outline-none placeholder:text-subtle-foreground'
const segment = (active: boolean) =>
  cn(
    'h-6 rounded-md px-2.5 text-xs transition-colors',
    active
      ? 'bg-accent font-medium text-foreground'
      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
  )
</script>

<template>
  <article>
    <PageHeader title="庫存設定" @back="emit('back')">
      <template #subtitle>跟著庫存同步到其他電腦</template>
    </PageHeader>

    <section aria-labelledby="holdings-fees" class="border-t">
      <h2 id="holdings-fees" :class="heading">手續費</h2>
      <div class="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 px-3 pb-2">
        <span class="self-start" :class="label">折數</span>
        <div class="min-w-0 space-y-1">
          <label :class="field">
            <input
              v-model="discount"
              type="text"
              inputmode="decimal"
              placeholder="不打折"
              aria-label="手續費折數"
              :aria-invalid="problems.discount !== null"
              :aria-describedby="problems.discount ? 'fee-discount-problem' : undefined"
              :class="input"
              @input="onFeeInput"
              @blur="onBlur"
            />
            <span class="text-xs text-muted-foreground">折</span>
          </label>
          <p
            v-if="problems.discount"
            id="fee-discount-problem"
            class="flex items-start gap-1 text-2xs text-muted-foreground"
            role="alert"
          >
            <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
            {{ problems.discount }}
          </p>
        </div>
        <span class="self-start" :class="label">整股最低</span>
        <div class="min-w-0 space-y-1">
          <label :class="field">
            <input
              v-model="minFee"
              type="text"
              inputmode="numeric"
              aria-label="整股的最低手續費"
              :aria-invalid="problems.minFee !== null"
              :aria-describedby="problems.minFee ? 'fee-minFee-problem' : undefined"
              :class="input"
              @input="onFeeInput"
              @blur="onBlur"
            />
            <span class="text-xs text-muted-foreground">元</span>
          </label>
          <p
            v-if="problems.minFee"
            id="fee-minFee-problem"
            class="flex items-start gap-1 text-2xs text-muted-foreground"
            role="alert"
          >
            <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
            {{ problems.minFee }}
          </p>
        </div>
        <span class="self-start" :class="label">零股最低</span>
        <div class="min-w-0 space-y-1">
          <label :class="field">
            <input
              v-model="minFeeOddLot"
              type="text"
              inputmode="numeric"
              aria-label="零股的最低手續費"
              :aria-invalid="problems.minFeeOddLot !== null"
              :aria-describedby="problems.minFeeOddLot ? 'fee-minFeeOddLot-problem' : undefined"
              :class="input"
              @input="onFeeInput"
              @blur="onBlur"
            />
            <span class="text-xs text-muted-foreground">元</span>
          </label>
          <p
            v-if="problems.minFeeOddLot"
            id="fee-minFeeOddLot-problem"
            class="flex items-start gap-1 text-2xs text-muted-foreground"
            role="alert"
          >
            <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
            {{ problems.minFeeOddLot }}
          </p>
        </div>
      </div>
      <div class="space-y-1 px-3 pb-3">
        <p v-if="error" class="flex items-start gap-1 text-2xs text-muted-foreground" role="alert">
          <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
          {{ error }}
        </p>
        <p class="text-2xs text-subtle-foreground">
          手續費 = 成交金額 × 0.1425% ×
          折數，無條件捨去到元，不到最低手續費時收最低手續費。各家券商零股的最低手續費不同，以對帳單為準。
        </p>
        <ul class="text-2xs text-subtle-foreground">
          <li v-for="example in examples" :key="example.text">
            {{ example.text }}：手續費 {{ formatMoney(example.fee) }} 元
          </li>
        </ul>
        <p class="text-2xs text-subtle-foreground">
          只影響新輸入交易的預設值與未實現損益的預估；已記下的交易保留當時的金額。
        </p>
      </div>
    </section>

    <section aria-labelledby="holdings-dividends" class="border-t">
      <h2 id="holdings-dividends" :class="heading">現金股利</h2>
      <div class="space-y-1.5 px-3 pb-3">
        <div class="flex flex-wrap gap-1" role="radiogroup" aria-labelledby="holdings-dividends">
          <button
            v-for="mode in MODES"
            :key="mode.id"
            type="button"
            role="radio"
            :aria-checked="current.cashDividends === mode.id"
            :class="segment(current.cashDividends === mode.id)"
            @click="apply({ cashDividends: mode.id })"
          >
            {{ mode.label }}
          </button>
        </div>
        <p class="text-2xs text-subtle-foreground">
          {{
            MODES.find((mode) => mode.id === current.cashDividends)?.hint
          }}會重算所有部位的成本與損益。
        </p>
      </div>
    </section>
  </article>
</template>
