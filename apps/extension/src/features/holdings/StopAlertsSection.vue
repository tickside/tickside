<script setup lang="ts">
import { Bell, BellOff, Plus, TriangleAlert, X } from '@lucide/vue'
import { computed, ref } from 'vue'

import type { Alert } from '@/domain/alerts'
import type { HoldingsSettings } from '@/domain/holdings'
import { describeConditions } from '@/features/alerts/text'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { useAlerts } from '@/stores/alerts'
import { cn } from '@/ui/cn'
import { formatPriceOf } from '@/ui/format'
import { toast } from '@/ui/toast/toast'

import { priceForReturn } from './holdings-view'
import {
  GAIN,
  LOSS,
  MAX_LOSS_PERCENT,
  STOP_LABEL,
  addStops,
  holdingAlertsOf,
  percentFrom,
  stopDrafts,
  stopKindOf,
  stopsMessage,
  thresholdOf,
  tickDirection,
  type StopKind,
} from './stop-alerts'

/**
 * 停損停利 on the holding page (ADR 0020): the holding alerts on this instrument, each with the
 * price its return threshold comes to now, and a two-field form that creates both at once. They
 * are ordinary alerts: a row opens the editor.
 */
const props = defineProps<{
  instrumentId: InstrumentId
  /** The position, for the prices the thresholds come to; `null` when flat or not known. */
  position: { shares: number; cost: number } | null
  /** Why there is no position to set stops on (shown when no alert is listed either). */
  unavailable: string
  settings: HoldingsSettings
  today: string
}>()
const emit = defineEmits<{ edit: [alertId: string] }>()

const store = useAlerts()
const firedFormat = new Intl.DateTimeFormat('zh-TW', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** The tick at which a stop of `kind` at return `target` first holds, as text. */
const priceAt = (kind: StopKind, target: number) => {
  if (!props.position) return null
  const price = priceForReturn(
    props.instrumentId,
    props.position,
    target,
    props.settings,
    props.today,
    tickDirection(kind),
  )
  return price === null ? null : `約 ${formatPriceOf(props.instrumentId, price)} 元`
}

const rows = computed(() =>
  holdingAlertsOf(store.alerts.value, props.instrumentId).map((alert) => {
    const threshold = thresholdOf(alert)
    const kind = stopKindOf(alert)
    const fired = alert.fired[props.instrumentId]
    const spent = alert.repeat === 'once' && fired !== undefined
    const muted = alert.muted.includes(props.instrumentId)
    const active = alert.enabled && !muted && !spent
    return {
      alert,
      active,
      kind: kind ? STOP_LABEL[kind] : '提醒',
      condition: describeConditions(alert.conditions, props.instrumentId),
      price: threshold === null || !kind ? null : priceAt(kind, threshold),
      state: !alert.enabled
        ? '已暫停'
        : muted
          ? '這一檔已暫停'
          : spent
            ? `${firedFormat.format(fired!)} 已通知`
            : '監看中',
    }
  }),
)

const adding = ref(false)
const showForm = computed(
  () => props.position !== null && (rows.value.length === 0 || adding.value),
)
const gain = ref('')
const loss = ref('')
const drafts = computed(() => stopDrafts(props.instrumentId, gain.value, loss.value))
const stops = [
  { kind: 'gain', label: STOP_LABEL.gain, template: GAIN, text: gain, sign: 1, max: undefined },
  {
    kind: 'loss',
    label: STOP_LABEL.loss,
    template: LOSS,
    text: loss,
    sign: -1,
    max: MAX_LOSS_PERCENT,
  },
] as const
/** Why a field is not a percent; `null` when it is one or empty. */
const problemOf = (item: (typeof stops)[number]) =>
  percentFrom(item.text.value, item.max) === null
    ? item.max
      ? `要是大於 0、小於 ${item.max} 的數字`
      : '要是大於 0 的數字'
    : null
/** The price a field's percent comes to. */
const preview = (item: (typeof stops)[number]) => {
  const value = percentFrom(item.text.value, item.max)
  return value ? priceAt(item.kind, (item.sign * value) / 100) : null
}

function create() {
  const list = drafts.value
  if (!list) return
  // One at a time: when the second fails the first stays, and the toast says which is which.
  const result = addStops(list, (draft) => store.add(draft))
  for (const kind of result.created) (kind === 'gain' ? gain : loss).value = ''
  toast(stopsMessage(result), result.failed.length > 0 ? { tone: 'warning' } : undefined)
  if (result.failed.length === 0) adding.value = false
}

function remove(alert: Alert) {
  const removed = store.remove(alert.id)
  if (removed) toast('已刪除提醒', { action: { label: '復原', run: () => store.restore(removed) } })
}

const field =
  'flex h-8 w-24 shrink-0 items-center gap-1 rounded-md border border-transparent bg-surface-sunken px-2.5 focus-within:border-ring focus-within:bg-surface'
</script>

<template>
  <section aria-labelledby="holding-stops" class="border-t">
    <h2
      id="holding-stops"
      class="flex h-8 items-center gap-1 px-3 text-2xs font-medium text-muted-foreground"
    >
      <span class="flex-1" title="持有報酬：未實現損益 ÷ 成本，扣預估的賣出手續費與證交稅">
        停損停利
      </span>
      <button
        v-if="position && rows.length > 0 && !adding"
        type="button"
        class="inline-flex h-6 items-center gap-1 rounded-md px-2 font-normal text-subtle-foreground hover:bg-accent hover:text-foreground"
        @click="adding = true"
      >
        <Plus class="size-3.5" />新增
      </button>
    </h2>

    <ul v-if="rows.length > 0" class="pb-1">
      <li v-for="row in rows" :key="row.alert.id" class="flex items-center gap-2 px-3 py-1">
        <component
          :is="row.active ? Bell : BellOff"
          :class="cn('size-3.5 shrink-0', row.active ? 'text-primary' : 'text-subtle-foreground')"
          aria-hidden="true"
        />
        <button
          type="button"
          class="min-w-0 flex-1 rounded-md text-left"
          :aria-label="`編輯提醒：${row.condition}`"
          @click="emit('edit', row.alert.id)"
        >
          <span :class="cn('block truncate text-xs', !row.active && 'text-muted-foreground')">
            {{ row.kind }}：{{ row.condition }}
          </span>
          <span v-if="row.price" class="block truncate text-2xs text-subtle-foreground">
            依目前的成本，{{ row.price }}
          </span>
        </button>
        <span class="shrink-0 text-2xs text-subtle-foreground">{{ row.state }}</span>
        <button
          type="button"
          aria-label="刪除提醒"
          title="刪除提醒"
          class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-danger-soft hover:text-danger"
          @click="remove(row.alert)"
        >
          <X class="size-3.5" />
        </button>
      </li>
    </ul>

    <form v-if="showForm" class="space-y-2 px-3 pb-3" @submit.prevent="create">
      <div
        v-for="item in stops"
        :key="item.label"
        class="flex flex-wrap items-center gap-x-2 gap-y-1"
      >
        <span class="w-8 shrink-0 text-xs text-muted-foreground">{{ item.label }}</span>
        <span class="text-xs">{{ item.template.label }}</span>
        <label :class="field">
          <input
            :value="item.text.value"
            type="text"
            inputmode="decimal"
            :aria-label="`${item.label}：${item.template.label} 幾 %`"
            :aria-invalid="problemOf(item) !== null"
            :aria-describedby="problemOf(item) ? `stop-${item.kind}-problem` : undefined"
            class="h-full min-w-0 flex-1 bg-transparent text-right text-sm outline-none placeholder:text-subtle-foreground"
            @input="item.text.value = ($event.target as HTMLInputElement).value"
          />
          <span class="text-xs text-muted-foreground">%</span>
        </label>
        <span
          v-if="problemOf(item)"
          :id="`stop-${item.kind}-problem`"
          class="inline-flex items-center gap-1 text-2xs text-muted-foreground"
        >
          <TriangleAlert class="size-3 shrink-0 text-warning" aria-hidden="true" />
          {{ problemOf(item) }}
        </span>
        <span v-else class="text-2xs text-subtle-foreground">{{ preview(item) }}</span>
      </div>
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <button
          type="submit"
          :disabled="!drafts"
          class="inline-flex h-7 items-center rounded-md border border-input px-2.5 text-xs hover:bg-accent disabled:opacity-50"
        >
          建立提醒
        </button>
        <button
          v-if="rows.length > 0"
          type="button"
          class="h-7 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
          @click="adding = false"
        >
          取消
        </button>
        <span class="text-2xs text-subtle-foreground">
          填一個或兩個，例如停利 20%、停損 10%；盤中檢查，成立時通知一次，之後可以重新啟用。
        </span>
      </div>
    </form>
    <p v-else-if="rows.length === 0" class="px-3 pb-3 text-xs text-muted-foreground">
      {{ unavailable || '持有中的部位才能設停損停利。' }}
    </p>
  </section>
</template>
