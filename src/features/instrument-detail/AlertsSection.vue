<script setup lang="ts">
import { Bell, Plus, RotateCcw, TriangleAlert, X } from '@lucide/vue'
import { computed, ref } from 'vue'

import { AlertError, describeCondition, type AlertCondition, type AlertKind } from '@/domain/alerts'
import type { InstrumentId } from '@/domain/instrument'
import type { Quote } from '@/domain/quote'
import { useAlerts } from '@/stores/alerts'
import { conditionHolds } from '@/compute/alerts'
import { roundToTick } from '@/domain/tick'
import { cn } from '@/ui/cn'
import { toast } from '@/ui/toast/toast'
import { formatPercent, formatPriceOf } from '@/ui/format'

/**
 * Alerts for one instrument (ADR 0009): the background checks them every 30 s during the session
 * and notifies once. Limit conditions are offered only where the market has price limits.
 */
const props = defineProps<{ instrumentId: InstrumentId; quote: Quote }>()

const store = useAlerts()
const alerts = computed(() => store.forInstrument(props.instrumentId))

interface KindOption {
  id: AlertKind | 'drop-below'
  label: string
  input?: 'price' | 'percent'
}
const options = computed<KindOption[]>(() => [
  { id: 'price-above', label: '價格 ≥', input: 'price' },
  { id: 'price-below', label: '價格 ≤', input: 'price' },
  { id: 'change-above', label: '漲幅 ≥', input: 'percent' },
  { id: 'drop-below', label: '跌幅 ≥', input: 'percent' },
  ...(props.quote.limitUp !== null
    ? ([
        { id: 'limit-up', label: '漲停' },
        { id: 'limit-down', label: '跌停' },
        { id: 'limit-up-opened', label: '漲停打開' },
      ] as const)
    : []),
])

const editing = ref(false)
const kind = ref<KindOption>(options.value[0]!)
const value = ref('')

function startEditing() {
  editing.value = true
  pick(options.value[0]!)
}

// A threshold at the current price would already hold and fire on the next check: start one
// percent away, on a valid tick, in the direction of the condition.
function pick(option: KindOption) {
  kind.value = option
  const base = props.quote.price ?? props.quote.prevClose
  if (option.id === 'price-above') {
    value.value = String(roundToTick(props.instrumentId, base * 1.01, 'up'))
  } else if (option.id === 'price-below') {
    value.value = String(roundToTick(props.instrumentId, base * 0.99, 'down'))
  } else {
    value.value = option.input === 'percent' ? '3' : ''
  }
}

/** The condition being edited already holds: it will fire on the next check. */
const alreadyMet = computed(() => {
  if (!valid.value) return false
  const condition = conditionOf(kind.value, Number(value.value))
  return conditionHolds(condition, props.quote, undefined)
})

function remove(id: string) {
  const removed = store.remove(id)
  if (!removed) return
  toast(`已刪除提醒「${describe(removed.alert.condition)}」`, {
    action: { label: '復原', run: () => store.restore(removed) },
  })
}

const valid = computed(() => !kind.value.input || Number(value.value) > 0)

function conditionOf(option: KindOption, n: number): AlertCondition {
  switch (option.id) {
    case 'price-above':
    case 'price-below':
      return { kind: option.id, price: n }
    case 'change-above':
      return { kind: 'change-above', ratio: n / 100 }
    case 'drop-below':
    case 'change-below':
      return { kind: 'change-below', ratio: -n / 100 }
    default:
      return { kind: option.id }
  }
}

function add() {
  if (!valid.value) return
  try {
    store.add(props.instrumentId, conditionOf(kind.value, Number(value.value)))
    editing.value = false
  } catch (error) {
    if (error instanceof AlertError) toast(error.message, { tone: 'warning' })
    else throw error
  }
}

const describe = (condition: AlertCondition) =>
  describeCondition(condition, {
    price: (n) => formatPriceOf(props.instrumentId, n),
    percent: formatPercent,
  })
const firedFormat = new Intl.DateTimeFormat('zh-TW', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const chip = (active: boolean) =>
  cn(
    'h-6 shrink-0 rounded-md px-2 text-xs transition-colors',
    active
      ? 'bg-accent font-medium text-foreground'
      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
  )
</script>

<template>
  <section aria-labelledby="detail-alerts">
    <h2
      id="detail-alerts"
      class="flex h-8 items-center justify-between px-3 text-2xs font-medium text-muted-foreground"
    >
      提醒
      <button
        v-if="!editing"
        type="button"
        class="inline-flex h-6 items-center gap-1 rounded-md px-2 font-normal text-subtle-foreground hover:bg-accent hover:text-foreground"
        @click="startEditing"
      >
        <Plus class="size-3.5" />新增
      </button>
    </h2>

    <ul v-if="alerts.length > 0" class="pb-1">
      <li
        v-for="alert in alerts"
        :key="alert.id"
        class="group flex h-8 items-center gap-2 px-3 text-xs"
      >
        <Bell
          :class="
            cn('size-3.5 shrink-0', alert.firedAt ? 'text-subtle-foreground' : 'text-primary')
          "
        />
        <span :class="cn('flex-1', alert.firedAt && 'text-muted-foreground')">
          {{ describe(alert.condition) }}
        </span>
        <span v-if="alert.firedAt" class="text-2xs text-subtle-foreground">
          {{ firedFormat.format(alert.firedAt) }} 已觸發
        </span>
        <span v-else class="text-2xs text-subtle-foreground">監看中</span>
        <button
          v-if="alert.firedAt"
          type="button"
          aria-label="重新啟用"
          title="重新啟用"
          class="grid size-6 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground"
          @click="store.rearm(alert.id)"
        >
          <RotateCcw class="size-3.5" />
        </button>
        <button
          type="button"
          aria-label="刪除提醒"
          title="刪除"
          class="grid size-6 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground"
          @click="remove(alert.id)"
        >
          <X class="size-3.5" />
        </button>
      </li>
    </ul>
    <p v-else-if="!editing" class="px-3 pb-3 text-xs text-muted-foreground">
      盤中每 30 秒檢查一次，條件成立時發出桌面通知。
    </p>

    <form v-if="editing" class="space-y-2 px-3 pb-3" @submit.prevent="add">
      <div class="flex flex-wrap gap-1" role="radiogroup" aria-label="條件">
        <button
          v-for="option in options"
          :key="option.id"
          type="button"
          role="radio"
          :aria-checked="option.id === kind.id"
          :class="chip(option.id === kind.id)"
          @click="pick(option)"
        >
          {{ option.label }}
        </button>
      </div>
      <div class="flex items-center gap-2">
        <label
          v-if="kind.input"
          class="flex h-8 flex-1 items-center gap-1 rounded-md border border-transparent bg-surface-sunken px-2.5 focus-within:border-ring focus-within:bg-surface"
        >
          <span class="text-xs text-muted-foreground">{{ kind.label }}</span>
          <input
            v-model="value"
            type="number"
            inputmode="decimal"
            min="0"
            step="any"
            required
            class="h-full min-w-0 flex-1 bg-transparent text-right text-sm outline-none"
            :aria-label="kind.label"
          />
          <span v-if="kind.input === 'percent'" class="text-xs text-muted-foreground">%</span>
        </label>
        <span v-else class="flex-1 text-xs text-muted-foreground">{{ kind.label }}時通知</span>
        <button
          type="button"
          class="h-8 rounded-md px-3 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
          @click="editing = false"
        >
          取消
        </button>
        <button
          type="submit"
          :disabled="!valid"
          class="h-8 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          新增提醒
        </button>
      </div>
      <!-- Warning hue on the icon only: as 11 px text it is 2.7:1 on the light background. -->
      <p
        v-if="alreadyMet"
        class="flex items-start gap-1 text-2xs text-muted-foreground"
        role="status"
      >
        <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
        目前已經符合這個條件，盤中下一次檢查（30 秒內）就會通知。
      </p>
    </form>
  </section>
</template>
