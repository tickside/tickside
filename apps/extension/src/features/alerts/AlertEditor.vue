<script setup lang="ts">
import { Trash2, TriangleAlert } from '@lucide/vue'
import { computed, nextTick, onMounted, ref, watch } from 'vue'

import {
  conditionHolds,
  conditionsApply,
  dataNeeded,
  isPostClose,
  METRICS,
} from '@/compute/alert-metrics'
import {
  buildCondition,
  choicesFor,
  comparatorOf,
  switchDirection,
  TEMPLATE_CATEGORIES,
  TEMPLATES,
  templateOf,
  templatesFor,
  toInputValue,
  type AlertTemplate,
} from '@/compute/alert-templates'
import {
  AlertError,
  DEFAULT_COOLDOWN_MINUTES,
  type AlertCondition,
  type AlertDraft,
  type AlertRepeat,
} from '@/domain/alerts'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf } from '@tickside/core/domain/market'
import { roundToTick } from '@tickside/core/domain/tick'
import { useAlertHistory } from '@/queries/alert-history'
import { useQuotes } from '@/queries/quotes'
import { useAlerts } from '@/stores/alerts'
import { cn } from '@/ui/cn'
import PageHeader from '@/ui/page/PageHeader.vue'
import SelectField from '@/ui/select/SelectField.vue'
import { toast } from '@/ui/toast/toast'

import TargetPicker from './TargetPicker.vue'
import {
  alertSentence,
  describeConditions,
  formatTargetOf,
  instrumentName,
  previewValue,
  repeatHint,
  REPEAT_SHORT,
  targetLabel,
} from './text'

/**
 * Create or edit an alert (ADR 0011) as one compact form, read top to bottom like the sentence at
 * the bottom: what it watches, the condition and its number, how often it may notify. The
 * condition's current value is shown for each target, so a threshold can be checked against
 * today's data, even after hours. Opened from an instrument, it starts on 價格 ≥ with the
 * number field focused: type a price, press Enter.
 */
const props = defineProps<{ alertId?: string; instrumentId?: InstrumentId }>()
const emit = defineEmits<{ back: [] }>()

const store = useAlerts()
const existing = computed(() => (props.alertId ? store.find(props.alertId) : undefined))

const kind = ref<'instruments' | 'group'>('instruments')
const ids = ref<InstrumentId[]>(props.instrumentId ? [props.instrumentId] : [])
const groupId = ref<string | null>(null)
const templateId = ref<string>(TEMPLATES[0]!.id)
const input = ref('')
/** The default last put in the field (`ConditionInput.filled`). */
const filledDefault = ref<string | null>(null)
const param = ref<number>(5)
const repeat = ref<AlertRepeat>('once')
const cooldown = ref(DEFAULT_COOLDOWN_MINUTES)
/** Conditions past the first, kept as they are (the editor shows one; the model allows more). */
const extraConditions = ref<readonly AlertCondition[]>([])
const valueInput = ref<HTMLInputElement>()

const members = computed<InstrumentId[]>(() => {
  if (kind.value === 'instruments') return ids.value
  const group = store.groups.value.find((g) => g.id === groupId.value)
  return group ? [...group.items] : []
})
const quotes = useQuotes(() => members.value.slice(0, 50))
const quoteOf = (id: InstrumentId) => quotes.data.value[id]
const nameOf = (id: InstrumentId) => instrumentName(id, quoteOf(id)?.name)

// Picked instruments narrow the list to conditions that apply to all of them; a group keeps
// every template and skips the members a condition does not apply to.
const offered = computed(() =>
  kind.value === 'instruments' && ids.value.length > 0 ? templatesFor(ids.value) : [...TEMPLATES],
)
const template = computed<AlertTemplate>(
  () => offered.value.find((t) => t.id === templateId.value) ?? offered.value[0] ?? TEMPLATES[0]!,
)
// The menu lists opposite pairs once (漲幅／跌幅); the switch next to it picks the direction.
const choices = computed(() => choicesFor(offered.value))
const choice = computed(
  () =>
    choices.value.find((c) => c.directions.some((d) => d.template.id === template.value.id)) ??
    choices.value[0]!,
)
const choiceGroups = computed(() =>
  TEMPLATE_CATEGORIES.map((category) => ({
    label: category,
    options: choices.value
      .filter((c) => c.category === category)
      .map((c) => ({ value: c.id, label: c.label })),
  })).filter((group) => group.options.length > 0),
)
// Another entry starts from its first direction, with that template's own number and window.
const choiceId = computed({
  get: () => choice.value.id,
  set: (id) => {
    const next = choices.value.find((c) => c.id === id)?.directions[0]?.template
    if (next && next.id !== templateId.value) start(next)
  },
})
/** The other direction keeps what was typed (see `switchDirection`). */
function pickDirection(next: AlertTemplate) {
  if (next.id === template.value.id) return
  const carried = switchDirection(
    template.value,
    next,
    { input: input.value, param: param.value, filled: filledDefault.value },
    defaultInput,
  )
  templateId.value = next.id
  input.value = carried.input
  param.value = carried.param
  filledDefault.value = carried.filled
}
/** `≥` or `≤` before the number: the menu and the switch name the thing, the field the bound. */
const comparator = computed(() => comparatorOf(template.value))
const paramGroups = computed(() => {
  const p = template.value.param
  return [{ options: (p?.options ?? []).map((n) => ({ value: n, label: p!.optionLabel(n) })) }]
})

function defaultInput(t: AlertTemplate): string {
  if (!t.input) return ''
  if (t.input.unit !== 'price') return String(t.input.default)
  // A threshold at the current price would hold at once: start one percent away, on a tick.
  const [only] = members.value
  const quote = members.value.length === 1 && only ? quoteOf(only) : undefined
  const base = quote ? (quote.price ?? quote.prevClose) : undefined
  if (!only || base === undefined) return ''
  return String(
    t.op === 'gte' ? roundToTick(only, base * 1.01, 'up') : roundToTick(only, base * 0.99, 'down'),
  )
}

function fillDefault(t: AlertTemplate) {
  input.value = defaultInput(t)
  filledDefault.value = input.value
}

/** A new template starts from its own default number and window. */
function start(next: AlertTemplate) {
  templateId.value = next.id
  fillDefault(next)
  param.value = next.param?.default ?? 5
}

// Fill the form once: from the alert being edited, else defaults (the price default needs the
// quote, which may arrive later).
let filled = false
watch(
  [existing, () => store.alerts.value.length],
  () => {
    if (filled) return
    const alert = existing.value
    if (props.alertId && !alert) return
    filled = true
    if (!alert) {
      fillDefault(template.value)
      return
    }
    if (alert.target.kind === 'group') {
      kind.value = 'group'
      groupId.value = alert.target.groupId
    } else {
      ids.value = [...alert.target.ids]
    }
    const [first, ...rest] = alert.conditions
    const t = first ? templateOf(first) : undefined
    if (first && t) {
      templateId.value = t.id
      const value = toInputValue(t, first.value)
      input.value = value === null ? '' : String(value)
      if (t.param) param.value = first.params?.[t.param.key] ?? t.param.default
    }
    extraConditions.value = rest
    repeat.value = alert.repeat
    cooldown.value = alert.cooldownMinutes
  },
  { immediate: true },
)
watch(
  () => (members.value[0] ? quoteOf(members.value[0])?.prevClose : undefined),
  () => {
    if (existing.value || template.value.input?.unit !== 'price' || input.value !== '') return
    fillDefault(template.value)
    // Still in the field, untouched: select the default so typing replaces it.
    if (document.activeElement === valueInput.value) void nextTick(() => valueInput.value?.select())
  },
)
// The chosen template no longer applies to the picked instruments: fall back to the first.
watch(offered, (list) => {
  if (!list.some((t) => t.id === templateId.value) && list[0]) start(list[0])
})

onMounted(() => {
  if (props.instrumentId && !props.alertId) {
    void nextTick(() => {
      valueInput.value?.focus()
      valueInput.value?.select()
    })
  }
})

// Bound by hand rather than `v-model`: on a `type="number"` input Vue's v-model hands back a
// number (or '' when empty), so the field's text would stop being a string.
function onValueInput(event: Event) {
  if (event.target instanceof HTMLInputElement) input.value = event.target.value
}
const number = computed(() => (input.value.trim() === '' ? null : Number(input.value)))
const condition = computed<AlertCondition>(() =>
  buildCondition(template.value, number.value, param.value),
)
const conditions = computed(() => [condition.value, ...extraConditions.value])

// Prices and volumes are positive; a percentage may go against the template (漲幅 ≥ −2%).
const inputValid = computed(() => {
  const unit = template.value.input?.unit
  if (!unit) return true
  const n = number.value
  if (n === null || !Number.isFinite(n)) return false
  return unit === 'percent' || n > 0
})
const targetValid = computed(() =>
  kind.value === 'instruments' ? ids.value.length > 0 : groupId.value !== null,
)
const valid = computed(() => inputValid.value && targetValid.value)

/** The volume unit when every target shares one (張 for Taiwan stocks, 口 for futures). */
const volumeUnit = computed(() => {
  const units = new Set(members.value.map((id) => marketOf(id).volumeUnit))
  return units.size === 1 ? [...units][0] : null
})
const suffix = computed(() =>
  template.value.input?.unit === 'volume' ? volumeUnit.value : template.value.input?.suffix,
)

/** Members the condition cannot be checked for (e.g. an index in a group, for volume). */
const skipped = computed(() => members.value.filter((id) => !conditionsApply(conditions.value, id)))
const judgedByBackground = computed(() => METRICS.get(template.value.metric)?.needsHistory === true)
// K-line conditions are previewed on the same candle history the background uses.
const history = useAlertHistory(
  () => members.value.slice(0, 50),
  () => dataNeeded(conditions.value),
)
const historyOf = (id: InstrumentId) => ({
  daily: history.daily.value[id] ?? null,
  intraday: history.intraday.value[id] ?? null,
  institutional: history.institutional.value[id] ?? null,
  margin: history.margin.value[id] ?? null,
})
const postClose = computed(() => isPostClose(conditions.value))
const checked = computed(() => members.value.filter((id) => !skipped.value.includes(id)))
const evaluated = computed(() =>
  judgedByBackground.value
    ? []
    : checked.value.map((id) => {
        const quote = quoteOf(id)
        const levels = historyOf(id)
        return {
          id,
          name: nameOf(id),
          // The editor fetches history for the first members only (one request a stock for chips).
          known:
            quote !== undefined &&
            [...dataNeeded(conditions.value)].every((level) => levels[level] !== null),
          value: quote ? previewValue(condition.value, quote, historyOf(id)) : null,
          holds:
            quote !== undefined &&
            inputValid.value &&
            conditions.value.every((c) =>
              conditionHolds(c, { quote, history: [], now: Date.now(), ...historyOf(id) }),
            ),
        }
      }),
)
// A few targets get a row each; more are summed up, naming only the ones that already hold.
const PREVIEW_ROWS = 3
const preview = computed(() => (evaluated.value.length <= PREVIEW_ROWS ? evaluated.value : []))
const previewSummary = computed(() => {
  const all = evaluated.value
  if (all.length <= PREVIEW_ROWS) return null
  const rows = all.filter((row) => row.known)
  const unknown = all.length - rows.length
  const rest = unknown > 0 ? `（另 ${unknown} 檔沒有預覽資料）` : ''
  if (rows.length === 0) return history.loading.value ? null : `目前沒有預覽資料${rest}`
  const holding = rows.filter((row) => row.holds)
  if (holding.length === 0) return `目前 ${rows.length} 檔都還不符合${rest}`
  const names = holding
    .slice(0, 3)
    .map((row) => row.name)
    .join('、')
  const more = holding.length > 3 ? ` 等 ${holding.length} 檔` : ''
  return `目前 ${rows.length} 檔中已有 ${holding.length} 檔符合：${names}${more}${rest}`
})
const alreadyMet = computed(() => evaluated.value.some((row) => row.holds))
// A post-close alert is judged once per data day and set of conditions (`judgedMark`): a new one,
// or an edit that changes the conditions, is judged on the latest day; an unchanged one is not.
const metNote = computed(() => {
  if (!postClose.value) return '目前已經符合，盤中下一次檢查就會通知。'
  const unchanged =
    existing.value !== undefined &&
    JSON.stringify(existing.value.conditions) === JSON.stringify(conditions.value)
  if (unchanged) return '最近一個資料日已經符合。'
  return `最近一個資料日已經符合，${existing.value ? '儲存' : '新增'}後下一次檢查就會通知。`
})

const REPEATS: AlertRepeat[] = ['once', 'daily', 'rearm']
const cooldownGroups = [{ options: [5, 10, 30, 60].map((m) => ({ value: m, label: `${m} 分鐘` })) }]

function draft(): AlertDraft {
  return {
    target:
      kind.value === 'instruments'
        ? { kind: 'instruments', ids: ids.value }
        : { kind: 'group', groupId: groupId.value ?? '' },
    conditions: conditions.value,
    repeat: repeat.value,
    cooldownMinutes: cooldown.value,
  }
}

/** The alert read back as one sentence, so the form can be checked before saving. */
const sentence = computed(() => {
  if (!targetValid.value || !inputValid.value) return null
  const alert = draft()
  const target = targetLabel(alert, store.groups.value, nameOf)
  const many = kind.value === 'group' || ids.value.length > 1
  const format = formatTargetOf(alert, members.value)
  return alertSentence(target, describeConditions(conditions.value, format), alert, many)
})

function save() {
  if (!valid.value) return
  try {
    if (existing.value) {
      store.update(existing.value.id, draft())
      toast('已更新提醒')
    } else {
      store.add(draft())
      toast('已新增提醒')
    }
    emit('back')
  } catch (error) {
    if (error instanceof AlertError) toast(error.message, { tone: 'warning' })
    else throw error
  }
}

function remove() {
  const alert = existing.value
  if (!alert) return
  const removed = store.remove(alert.id)
  emit('back')
  if (removed) toast('已刪除提醒', { action: { label: '復原', run: () => store.restore(removed) } })
}

const label = 'flex h-8 items-center text-xs text-muted-foreground'
const hint = 'text-2xs text-subtle-foreground'
const field =
  'flex h-8 items-center gap-1 rounded-md border border-transparent bg-surface-sunken px-2.5 focus-within:border-ring focus-within:bg-surface'
const segment = (active: boolean) =>
  cn(
    'h-6 rounded-md px-2.5 text-xs transition-colors',
    active
      ? 'bg-accent font-medium text-foreground'
      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
  )
</script>

<template>
  <article class="flex min-h-full flex-col">
    <!-- pt-2: the search bar is folded away here, as on the detail page. -->
    <PageHeader class="pt-2" :title="existing ? '編輯提醒' : '新增提醒'" @back="emit('back')">
      <template #subtitle>{{
        postClose
          ? '收盤後資料公布時檢查，成立時發出桌面通知'
          : '盤中每 30 秒檢查一次，成立時發出桌面通知'
      }}</template>
    </PageHeader>

    <form class="flex flex-1 flex-col" @submit.prevent="save">
      <div
        class="grid flex-1 grid-cols-[2.5rem_minmax(0,1fr)] content-start gap-x-3 gap-y-5 border-t px-3 pt-4 pb-6"
      >
        <span :class="label" class="h-6">對象</span>
        <TargetPicker
          v-model:kind="kind"
          v-model:ids="ids"
          v-model:group-id="groupId"
          :name-of="nameOf"
        />

        <span :class="label">條件</span>
        <div class="min-w-0 space-y-1.5">
          <!-- Two halves that wrap as wholes in a narrow panel: what (and which way), then how much. -->
          <div class="flex flex-wrap gap-1.5">
            <!-- Sized by its content, so it wraps only when the menu's label and the switch need it;
                 in the narrowest panel the switch itself drops below a long label. -->
            <div class="flex min-w-0 flex-[1_1_auto] flex-wrap items-center gap-1.5">
              <SelectField
                v-model="choiceId"
                :groups="choiceGroups"
                label="條件"
                class="min-w-28 flex-[1_1_auto]"
              />
              <div
                v-if="choice.directions.length > 1"
                class="flex shrink-0 gap-1"
                role="radiogroup"
                aria-label="方向"
              >
                <button
                  v-for="d in choice.directions"
                  :key="d.template.id"
                  type="button"
                  role="radio"
                  :aria-checked="d.template.id === template.id"
                  :class="segment(d.template.id === template.id)"
                  @click="pickDirection(d.template)"
                >
                  {{ d.label }}
                </button>
              </div>
            </div>
            <div v-if="template.param || template.input" class="flex shrink-0 gap-1.5">
              <SelectField
                v-if="template.param"
                v-model="param"
                :groups="paramGroups"
                :label="template.param.label"
                class="w-22 shrink-0"
              />
              <label v-if="template.input" :class="[field, 'w-24 shrink-0']">
                <span v-if="comparator" class="text-xs text-muted-foreground">{{
                  comparator
                }}</span>
                <input
                  ref="valueInput"
                  :value="input"
                  type="number"
                  inputmode="decimal"
                  :min="template.input.unit === 'percent' ? undefined : 0"
                  step="any"
                  required
                  class="h-full min-w-0 flex-1 bg-transparent text-right text-sm outline-none"
                  :aria-label="`${template.label} 的數值`"
                  @input="onValueInput"
                />
                <span v-if="suffix" class="text-xs text-muted-foreground">{{ suffix }}</span>
              </label>
            </div>
          </div>
          <p :class="hint">{{ template.hint }}</p>

          <ul v-if="preview.length > 0" class="space-y-0.5 pt-1 text-xs" aria-label="目前的數值">
            <li v-for="row in preview" :key="row.id" class="flex items-center gap-2">
              <span class="min-w-0 flex-1 truncate text-muted-foreground">{{ row.name }}</span>
              <span v-if="row.value !== null" :class="row.holds && 'font-medium'">
                <span class="text-2xs text-subtle-foreground">目前</span> {{ row.value }}
              </span>
              <span v-if="row.holds" :class="hint">已符合</span>
            </li>
          </ul>
          <p v-if="previewSummary" class="pt-1 text-xs text-muted-foreground">
            {{ previewSummary }}
          </p>
          <p v-if="judgedByBackground" :class="hint">
            這個條件要和前幾次檢查比較，只能在盤中由背景判斷。
          </p>
          <p v-if="skipped.length > 0" :class="hint">
            {{ skipped.length }} 檔不適用這個條件（例如指數沒有漲跌停），不會檢查。
          </p>
          <!-- Warning hue on the icon only: as 11 px text it is 2.7:1 on the light background. -->
          <p
            v-if="alreadyMet"
            class="flex items-start gap-1 text-2xs text-muted-foreground"
            role="status"
          >
            <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
            {{ metNote }}
          </p>
        </div>

        <span :class="label" class="h-6">頻率</span>
        <div class="min-w-0 space-y-1.5">
          <div class="flex flex-wrap gap-1" role="radiogroup" aria-label="頻率">
            <button
              v-for="r in REPEATS"
              :key="r"
              type="button"
              role="radio"
              :aria-checked="repeat === r"
              :class="segment(repeat === r)"
              @click="repeat = r"
            >
              {{ REPEAT_SHORT[r] }}
            </button>
          </div>
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p :class="hint">{{ repeatHint(repeat, postClose) }}</p>
            <!-- Post-close alerts count data days, so an interval in minutes means nothing. -->
            <SelectField
              v-if="repeat === 'rearm' && !postClose"
              v-model="cooldown"
              :groups="cooldownGroups"
              label="最短間隔"
              class="w-28"
            />
          </div>
        </div>
      </div>

      <div class="sticky bottom-0 space-y-2 border-t bg-background px-3 py-2">
        <p v-if="sentence" class="text-xs text-muted-foreground" aria-live="polite">
          {{ sentence }}
        </p>
        <div class="flex items-center gap-2">
          <button
            v-if="existing"
            type="button"
            class="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs text-danger hover:bg-danger-soft"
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
            :disabled="!valid"
            class="h-8 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {{ existing ? '儲存' : '新增提醒' }}
          </button>
        </div>
      </div>
    </form>
  </article>
</template>
