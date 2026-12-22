<script setup lang="ts">
import { Bell, BellOff, ChevronDown, ChevronUp, Plus, TriangleAlert, X } from '@lucide/vue'
import { computed, ref } from 'vue'

import type { Alert } from '@/domain/alerts'
import type { HoldingsSettings } from '@/domain/holdings'
import { describeConditions } from '@/features/alerts/text'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { useAlerts } from '@/stores/alerts'
import { cn } from '@/ui/cn'
import { formatPriceOf } from '@/ui/format'
import { toast } from '@/ui/toast/toast'
import Tooltip from '@/ui/tooltip/Tooltip'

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
  thresholdText,
  tickDirection,
  type StopKind,
} from './stop-alerts'

/**
 * 停損停利 on the holding page (ADR 0020), folded into one line of the position's figures: the
 * stops set (`停利 +20% · 停損 −10%`), 未設定, or why none can be set. Opening it lists the
 * holding alerts on this instrument, each with the price its threshold comes to now, and a
 * two-field form that creates both at once. They are ordinary alerts: a row opens the editor.
 * Set once and rarely touched, so it stays folded until asked for.
 */
const props = defineProps<{
  instrumentId: InstrumentId
  /** The position, for the prices the thresholds come to; `null` when flat or not known. */
  position: { shares: number; cost: number } | null
  /** Why there is no position to set stops on, in a few words, and as a sentence (the hover). */
  unavailable: { label: string; reason: string }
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
      // The folded line's words for it: `停利 +20%`, and why it is not watching when it is not.
      brief: [
        kind ? STOP_LABEL[kind] : '提醒',
        threshold === null ? undefined : thresholdText(threshold),
        active ? undefined : !alert.enabled || muted ? '已暫停' : '已通知',
      ]
        .filter(Boolean)
        .join(' '),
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

/** Something to open: stops to list, or a position to set them on. */
const openable = computed(() => rows.value.length > 0 || props.position !== null)
const open = ref(false)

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

const definition = '持有報酬：未實現損益 ÷ 成本，扣預估的賣出手續費與證交稅'
const line = 'flex h-8 w-full items-center gap-2 px-3 text-left text-xs'
const field =
  'flex h-8 w-24 shrink-0 items-center gap-1 rounded-md border border-transparent bg-surface-sunken px-2.5 focus-within:border-ring focus-within:bg-surface'
const textButton =
  'inline-flex h-6 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground'
</script>

<template>
  <section aria-labelledby="holding-stops">
    <!-- The disclosure pattern: a heading holding the button. The section is named by the
         label alone, not by the stops listed after it. -->
    <h2 v-if="openable">
      <button
        type="button"
        :aria-expanded="open"
        :aria-controls="open ? 'holding-stops-panel' : undefined"
        :class="cn(line, 'transition-colors hover:bg-accent')"
        @click="open = !open"
      >
        <Tooltip :text="definition">
          <span id="holding-stops" class="shrink-0 text-muted-foreground">停損停利</span>
        </Tooltip>
        <span v-if="rows.length > 0" class="min-w-0 flex-1 truncate text-right">
          <template v-for="(row, i) in rows" :key="row.alert.id">
            <span v-if="i > 0" class="text-subtle-foreground"> · </span>
            <span :class="!row.active && 'text-muted-foreground'">{{ row.brief }}</span>
          </template>
        </span>
        <span v-else class="min-w-0 flex-1 truncate text-right text-subtle-foreground">未設定</span>
        <component
          :is="open ? ChevronUp : ChevronDown"
          class="-mr-0.5 size-3.5 shrink-0 text-subtle-foreground"
          aria-hidden="true"
        />
      </button>
    </h2>
    <!-- Nothing to open: the line says why, its hover in full. -->
    <Tooltip v-else :text="unavailable.reason">
      <div :class="line">
        <h2 id="holding-stops" class="shrink-0 font-normal text-muted-foreground">停損停利</h2>
        <span class="min-w-0 flex-1 truncate text-right text-subtle-foreground">
          {{ unavailable.label || unavailable.reason }}
        </span>
      </div>
    </Tooltip>

    <div v-if="open && openable" id="holding-stops-panel" class="pb-2">
      <ul v-if="rows.length > 0">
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
          <Tooltip text="刪除提醒">
            <button
              type="button"
              aria-label="刪除提醒"
              class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-danger-soft hover:text-danger"
              @click="remove(row.alert)"
            >
              <X class="size-3.5" />
            </button>
          </Tooltip>
        </li>
      </ul>
      <div v-if="position && rows.length > 0 && !adding" class="px-1.5 pt-1">
        <button type="button" :class="textButton" @click="adding = true">
          <Plus class="size-3.5" />新增
        </button>
      </div>
      <!-- Without a position the rows stand alone: say why none can be added. -->
      <p v-else-if="!position" class="px-3 pt-1 text-2xs text-subtle-foreground">
        {{ unavailable.reason }}
      </p>

      <form
        v-if="showForm"
        :class="cn('space-y-2 px-3', rows.length > 0 ? 'pt-2' : 'pt-1')"
        @submit.prevent="create"
      >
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
    </div>
  </section>
</template>
