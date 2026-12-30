<script setup lang="ts">
import { Plus, Trash2, TriangleAlert, X } from '@lucide/vue'
import { computed, nextTick, onMounted, ref, watch, useTemplateRef } from 'vue'

import {
  conditionHolds,
  conditionsApply,
  conditionsExtendable,
  dataNeeded,
  extendedSessionQuote,
  hasExtendedHours,
  METRICS,
  postCloseDate,
} from '@/compute/alert-metrics'
import { canCombine, isPostClose } from '@/compute/alert-combine'
import {
  buildCondition,
  choicesFor,
  combinableWith,
  comparatorOf,
  nextTemplate,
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
  MAX_CONDITIONS,
  type AlertCondition,
  type AlertDraft,
  type AlertRepeat,
} from '@/domain/alerts'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf } from '@tickside/core/domain/market'
import { roundToTick } from '@tickside/core/domain/tick'
import { useAlertHistory } from '@/queries/alert-history'
import { useNasdaqAccess } from '@/queries/extended-quotes'
import { useQuotes } from '@/queries/quotes'
import { useAlerts } from '@/stores/alerts'
import { usePageFooterOffset } from '@/ui/page/footer-offset'
import { useKeptForm } from '@/ui/page/page-memory'
import PageHeader from '@/ui/page/PageHeader.vue'
import SegmentedControl from '@/ui/segmented/SegmentedControl.vue'
import SelectField from '@/ui/select/SelectField.vue'
import { toast } from '@/ui/toast/toast'
import Tooltip from '@/ui/tooltip/Tooltip'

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
 * the bottom: what it watches, the conditions (all must hold) and their numbers, how often it may
 * notify. Each condition's current value is shown for each target, so a threshold can be checked
 * against today's data, even after hours. Opened from an instrument, it starts on 價格 ≥ with the
 * number field focused: type a price, press Enter.
 */
const props = defineProps<{ alertId?: string; instrumentId?: InstrumentId }>()
const emit = defineEmits<{ back: [] }>()

const store = useAlerts()
const existing = computed(() => (props.alertId ? store.find(props.alertId) : undefined))

const kind = ref<'instruments' | 'group'>('instruments')
const ids = ref<InstrumentId[]>(props.instrumentId ? [props.instrumentId] : [])
const groupId = ref<string | null>(null)
const repeat = ref<AlertRepeat>('once')
const cooldown = ref(DEFAULT_COOLDOWN_MINUTES)
/** 含盤前、盤後與夜間 (ADR 0016): asked for; saved only where it can apply (`extendedOn`). */
const extendedHours = ref(false)

/** One condition being edited: its template, the typed number (as text) and the parameter. */
interface ConditionRow {
  /** Stable across edits, for the list's keys. */
  key: number
  templateId: string
  input: string
  /** The default last put in the field (`ConditionInput.filled`); each row has its own. */
  filled: string | null
  param: number
  /** A stored condition no template describes (from a newer version): saved back as it is. */
  raw?: AlertCondition
}
let nextKey = 0
const TEMPLATE_BY_ID = new Map(TEMPLATES.map((t) => [t.id, t]))
const rows = ref<ConditionRow[]>([
  { key: nextKey++, templateId: TEMPLATES[0]!.id, input: '', filled: '', param: 5 },
])
// A notification can lead away from a half-written alert: back from there it is as it was.
// Unless the alert has been changed or deleted since: then the form is of one that is no more.
const asEdited = (alert: AlertDraft) =>
  JSON.stringify([
    alert.target,
    alert.conditions,
    alert.repeat,
    alert.cooldownMinutes,
    alert.extendedHours === true,
  ])
const source = ref<string | null>(null)
const form = useKeptForm(
  { kind, ids, groupId, repeat, cooldown, extendedHours, rows, source },
  (kept) => !props.alertId || (!!existing.value && kept.source === asEdited(existing.value)),
)
nextKey = Math.max(nextKey, ...rows.value.map(({ key }) => key + 1))
const valueInputs = new Map<number, HTMLInputElement>()
const addButton = ref<HTMLButtonElement>()
function bindValueInput(key: number, el: unknown) {
  if (el instanceof HTMLInputElement) valueInputs.set(key, el)
  else valueInputs.delete(key)
}

const members = computed<InstrumentId[]>(() => {
  if (kind.value === 'instruments') return ids.value
  const group = store.groups.value.find((g) => g.id === groupId.value)
  return group ? [...group.items] : []
})
// With US extended hours on, the preview judges the last extended trade as the background will.
const quotes = useQuotes(() => members.value.slice(0, 50), { extended: true })

// US extended hours: offered when a target is a US stock, judged on price and change only.
const usStocks = computed(() => members.value.some(hasExtendedHours))
const extendable = computed(() => conditionsExtendable(conditions.value))
const extendedOn = computed(() => extendedHours.value && usStocks.value && extendable.value)
const nasdaq = useNasdaqAccess(usStocks)
/** No await before `nasdaq.request()`: the browser needs this click's gesture. */
async function setExtended(on: boolean) {
  if (!on || nasdaq.granted.value) {
    extendedHours.value = on
    return
  }
  if (await nasdaq.request()) extendedHours.value = true
  else toast('沒有取得連到 Nasdaq 的授權，無法查延長時段的成交', { tone: 'warning' })
}
const sessionHint = computed(() => {
  if (!extendable.value) return '延長時段只判斷價格與漲跌幅；這些條件只在正規時段檢查。'
  if (!extendedOn.value) return '只在美股正規時段檢查。'
  const others = members.value.some((id) => !hasExtendedHours(id)) ? '其他商品照舊。' : ''
  return `美股盤前、盤後與夜間也檢查，用 Nasdaq 的最後成交，漲跌幅對前一次正規收盤。${others}`
})
const quoteOf = (id: InstrumentId) => quotes.data.value[id]
const nameOf = (id: InstrumentId) => instrumentName(id, quoteOf(id)?.name)

// Picked instruments narrow the list to conditions that apply to all of them; a group keeps
// every template and skips the members a condition does not apply to.
const offered = computed(() =>
  kind.value === 'instruments' && ids.value.length > 0 ? templatesFor(ids.value) : [...TEMPLATES],
)

const templateOfRow = (row: ConditionRow) =>
  row.raw ? undefined : TEMPLATE_BY_ID.get(row.templateId)
const numberOf = (row: ConditionRow) => (row.input.trim() === '' ? null : Number(row.input))
function conditionOf(row: ConditionRow): AlertCondition {
  const template = templateOfRow(row)
  return row.raw ?? buildCondition(template ?? TEMPLATES[0]!, numberOf(row), row.param)
}
const conditions = computed(() => rows.value.map(conditionOf))

// Prices and volumes are positive; a percentage may go against the template (漲幅 ≥ −2%).
function rowValid(row: ConditionRow): boolean {
  const unit = templateOfRow(row)?.input?.unit
  if (!unit) return true
  const n = numberOf(row)
  if (n === null || !Number.isFinite(n)) return false
  return unit === 'percent' || n > 0
}

/** The volume unit when every target shares one (張 for Taiwan stocks, 口 for futures). */
const volumeUnit = computed(() => {
  const units = new Set(members.value.map((id) => marketOf(id).volumeUnit))
  return units.size === 1 ? [...units][0] : null
})

/** Only metrics compared with earlier checks: the editor cannot preview them. */
// Holding conditions read the user's position, which only the background puts together.
const judgedByBackground = (condition: AlertCondition) => {
  const metric = METRICS.get(condition.metric)
  return metric?.needsHistory === true || metric?.holding === true
}

/** What each row shows: its menu (only what combines with the other rows), switch and field. */
const views = computed(() =>
  rows.value.map((row, index) => {
    const others = conditions.value.filter((_, i) => i !== index)
    const fits = combinableWith(offered.value, others)
    const template = templateOfRow(row)
    // The menu lists opposite pairs once (漲幅／跌幅); the switch next to it picks the direction.
    const choices = choicesFor(fits)
    const choice = template
      ? (choices.find((c) => c.directions.some((d) => d.template.id === template.id)) ?? choices[0])
      : undefined
    const groups = TEMPLATE_CATEGORIES.map((category) => ({
      label: category,
      options: choices
        .filter((c) => c.category === category)
        .map((c) => ({ value: c.id, label: c.label })),
    })).filter((group) => group.options.length > 0)
    const p = template?.param
    return {
      row,
      template,
      choice,
      choiceGroups: groups,
      // Said in the menu, below the entries: why some are not there.
      menuNote:
        fits.length === offered.value.length
          ? undefined
          : `籌碼條件在收盤後判斷，只能和籌碼條件組合。${
              isPostClose(others)
                ? '要改用其他條件，先移除其他籌碼條件。'
                : '要改用籌碼條件，先移除其他條件。'
            }`,
      /** `≥` or `≤` before the number: the menu and the switch name the thing, the field the bound. */
      comparator: template ? comparatorOf(template) : null,
      paramGroups: [
        { options: (p?.options ?? []).map((n) => ({ value: n, label: p!.optionLabel(n) })) },
      ],
      suffix: template?.input?.unit === 'volume' ? volumeUnit.value : template?.input?.suffix,
      valid: rowValid(row),
      background: judgedByBackground(conditions.value[index]!),
    }
  }),
)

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

/** A row on a template, from its own default number and window. */
function freshRow(next: AlertTemplate, key = nextKey++): ConditionRow {
  const input = defaultInput(next)
  return { key, templateId: next.id, input, filled: input, param: next.param?.default ?? 5 }
}
function replaceRow(index: number, row: ConditionRow) {
  rows.value = rows.value.map((old, i) => (i === index ? row : old))
}

/** Another menu entry starts from its first direction, with that template's number and window. */
function pickChoice(index: number, choiceId: string) {
  const view = views.value[index]
  if (!view) return
  const next = choicesFor(
    combinableWith(
      offered.value,
      conditions.value.filter((_, i) => i !== index),
    ),
  ).find((c) => c.id === choiceId)?.directions[0]?.template
  if (next && next.id !== view.row.templateId) replaceRow(index, freshRow(next, view.row.key))
}
/** The other direction keeps what was typed (see `switchDirection`). */
function pickDirection(index: number, next: AlertTemplate) {
  const row = rows.value[index]
  const from = row && templateOfRow(row)
  if (!row || !from || next.id === from.id) return
  const carried = switchDirection(
    from,
    next,
    { input: row.input, param: row.param, filled: row.filled },
    defaultInput,
  )
  replaceRow(index, { ...row, templateId: next.id, ...carried })
}
function setParam(index: number, param: number) {
  const row = rows.value[index]
  if (row) replaceRow(index, { ...row, param })
}
// Bound by hand rather than `v-model`: on a `type="number"` input Vue's v-model hands back a
// number (or '' when empty), so the field's text would stop being a string.
function onValueInput(index: number, event: Event) {
  const row = rows.value[index]
  if (row && event.target instanceof HTMLInputElement) {
    replaceRow(index, { ...row, input: event.target.value })
  }
}

// Fill the form once: from the alert being edited, else defaults (the price default needs the
// quote, which may arrive later).
let filled = form.restored
watch(
  [existing, () => store.alerts.value.length],
  () => {
    if (filled) return
    const alert = existing.value
    if (props.alertId && !alert) return
    filled = true
    if (!alert) {
      rows.value = [freshRow(TEMPLATES[0]!)]
      return
    }
    source.value = asEdited(alert)
    if (alert.target.kind === 'group') {
      kind.value = 'group'
      groupId.value = alert.target.groupId
    } else {
      ids.value = [...alert.target.ids]
    }
    rows.value = alert.conditions.map((condition) => {
      const t = templateOf(condition)
      if (!t)
        return { key: nextKey++, templateId: '', input: '', filled: null, param: 5, raw: condition }
      const value = toInputValue(t, condition.value)
      return {
        key: nextKey++,
        templateId: t.id,
        input: value === null ? '' : String(value),
        filled: null,
        param: t.param ? (condition.params?.[t.param.key] ?? t.param.default) : 5,
      }
    })
    repeat.value = alert.repeat
    cooldown.value = alert.cooldownMinutes
    extendedHours.value = alert.extendedHours === true
  },
  { immediate: true },
)
// A price default left empty for want of a quote is filled when the quote arrives.
watch(
  () => (members.value[0] ? quoteOf(members.value[0])?.prevClose : undefined),
  () => {
    rows.value.forEach((row, index) => {
      const t = templateOfRow(row)
      if (t?.input?.unit !== 'price' || row.input !== '' || row.filled !== '') return
      replaceRow(index, freshRow(t, row.key))
      // Still in the field, untouched: select the default so typing replaces it.
      const field = valueInputs.get(row.key)
      if (field && document.activeElement === field) void nextTick(() => field.select())
    })
  },
)
// A template no longer applies to the picked instruments: the first row falls back to the first
// one that does; a later row goes (an empty stand-in would repeat the first), with a toast.
watch(offered, (list) => {
  const kept: ConditionRow[] = []
  for (const row of rows.value) {
    const before = kept.map(conditionOf)
    if (row.raw) {
      if (canCombine([...before, row.raw])) kept.push(row)
      continue
    }
    const fits = combinableWith(list, before)
    if (fits.some((t) => t.id === row.templateId)) kept.push(row)
    else if (kept.length === 0 && fits[0]) kept.push(freshRow(fits[0], row.key))
  }
  if (kept.length < rows.value.length) {
    toast('移除了不適用於這些商品的條件', { tone: 'warning' })
  }
  rows.value = kept.length > 0 ? kept : [freshRow(list[0] ?? TEMPLATES[0]!)]
})

onMounted(() => {
  if (props.instrumentId && !props.alertId && !form.restored) {
    void nextTick(() => {
      const field = valueInputs.get(rows.value[0]!.key)
      field?.focus()
      field?.select()
    })
  }
})

const targetValid = computed(() =>
  kind.value === 'instruments' ? ids.value.length > 0 : groupId.value !== null,
)
const valid = computed(() => rows.value.every(rowValid) && targetValid.value)

/** Members the conditions cannot be checked for (e.g. an index in a group, for volume). */
const skipped = computed(() => members.value.filter((id) => !conditionsApply(conditions.value, id)))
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
  // Only holding conditions use payouts, and the editor leaves those to the background.
  dividends: null,
})
const postClose = computed(() => isPostClose(conditions.value))
const checked = computed(() => members.value.filter((id) => !skipped.value.includes(id)))
/**
 * The quote a target is judged on now: its last extended trade while that is today's and the
 * alert includes extended hours (`extendedSessionQuote`, as in the background), else the quote.
 */
function judgedQuoteOf(id: InstrumentId) {
  const quote = quoteOf(id)
  return (extendedOn.value && quote && extendedSessionQuote(quote, Date.now())) || quote
}
/** Whether a condition holds for a target now (unknown data and empty numbers do not). */
function holdsFor(id: InstrumentId, condition: AlertCondition): boolean {
  const quote = judgedQuoteOf(id)
  return (
    quote !== undefined &&
    conditionHolds(condition, { quote, history: [], now: Date.now(), ...historyOf(id) })
  )
}
const evaluated = computed(() =>
  checked.value.map((id) => {
    const quote = judgedQuoteOf(id)
    const levels = historyOf(id)
    // The editor fetches history for the first members only (one request a stock for chips).
    const known = (condition: AlertCondition) =>
      quote !== undefined &&
      !judgedByBackground(condition) &&
      [...dataNeeded([condition])].every((level) => levels[level] !== null)
    const each = conditions.value.map((condition, index) => ({
      known: known(condition),
      value:
        quote && !judgedByBackground(condition) ? previewValue(condition, quote, levels) : null,
      holds: views.value[index]!.valid && holdsFor(id, condition),
    }))
    const allKnown = each.every((e) => e.known)
    // Chip series on different latest days: the background waits for the one behind
    // (`postCloseDate`), so neither does the preview judge numbers from different days.
    const waiting = allKnown && postClose.value && postCloseDate(conditions.value, levels) === null
    return {
      id,
      name: nameOf(id),
      each,
      known: allKnown && !waiting,
      waiting,
      holds: !waiting && each.every((e) => e.holds),
    }
  }),
)
const anyBackground = computed(() => conditions.value.some(judgedByBackground))
const waitingNames = computed(() =>
  evaluated.value.filter((row) => row.waiting).map((row) => row.name),
)
// A few targets get a row each under every condition; more are summed up once, naming only the
// ones that already hold.
const PREVIEW_ROWS = 3
const many = computed(() => evaluated.value.length > PREVIEW_ROWS)
/** Under each condition, with many targets and more than one condition: how many it holds for. */
function rowSummary(index: number): string | null {
  if (!many.value || rows.value.length < 2 || views.value[index]?.background) return null
  const known = evaluated.value.filter((target) => target.each[index]?.known)
  if (known.length === 0) return null
  const holding = known.filter((target) => target.each[index]?.holds).length
  return `目前 ${known.length} 檔中 ${holding} 檔符合這個條件`
}
const previewSummary = computed(() => {
  const all = evaluated.value
  if (!many.value || anyBackground.value) return null
  const withData = all.filter((row) => row.known)
  const unknown = all.length - withData.length
  const rest = unknown > 0 ? `（另 ${unknown} 檔沒有預覽資料）` : ''
  if (withData.length === 0) return history.loading.value ? null : `目前沒有預覽資料${rest}`
  const every = conditions.value.length > 1 ? '全部條件' : ''
  const holding = withData.filter((row) => row.holds)
  if (holding.length === 0) return `目前 ${withData.length} 檔都還不符合${every}${rest}`
  const names = holding
    .slice(0, 3)
    .map((row) => row.name)
    .join('、')
  const more = holding.length > 3 ? ` 等 ${holding.length} 檔` : ''
  return `目前 ${withData.length} 檔中已有 ${holding.length} 檔符合${every}：${names}${more}${rest}`
})
// Unknown while a condition compares against earlier checks: only the background can tell.
const alreadyMet = computed(() => !anyBackground.value && evaluated.value.some((row) => row.holds))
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

/** The template the next condition starts from (`nextTemplate`): none past the limit. */
const addable = computed(() =>
  rows.value.length < MAX_CONDITIONS
    ? nextTemplate(offered.value, conditions.value, (t) => {
        const typed = defaultInput(t)
        const condition = buildCondition(t, typed === '' ? null : Number(typed), t.param?.default)
        return checked.value.some((id) => holdsFor(id, condition))
      })
    : undefined,
)
const rowElements = new Map<number, HTMLElement>()
function bindRow(key: number, el: unknown) {
  if (el instanceof HTMLElement) rowElements.set(key, el)
  else rowElements.delete(key)
}
/** Focus a row's number (selected, so typing replaces the default), else its menu. */
function focusRow(key: number) {
  const field = valueInputs.get(key)
  if (field) {
    field.focus()
    field.select()
    return
  }
  rowElements.get(key)?.querySelector<HTMLElement>('[role="combobox"]')?.focus()
}
async function addCondition() {
  const next = addable.value
  if (!next) return
  const row = freshRow(next)
  rows.value = [...rows.value, row]
  await nextTick()
  focusRow(row.key)
}
/** Removing a row can be undone from the toast, like other removals. */
async function removeCondition(index: number) {
  const removed = rows.value[index]
  if (!removed || rows.value.length < 2) return
  rows.value = rows.value.filter((_, i) => i !== index)
  await nextTick()
  // Focus stays in the conditions: on 加條件, else on the row before (or now first).
  if (addButton.value) addButton.value.focus()
  else focusRow(rows.value[Math.max(0, index - 1)]!.key)
  toast('已移除條件', {
    action: {
      label: '復原',
      run: () => {
        if (rows.value.some((r) => r.key === removed.key)) return
        if (rows.value.length >= MAX_CONDITIONS) {
          toast(`已經有 ${MAX_CONDITIONS} 個條件，無法復原`, { tone: 'warning' })
          return
        }
        // The other rows may have changed since: put it back only if it still fits beside them.
        const others = rows.value.map(conditionOf)
        const fits = removed.raw
          ? canCombine([...others, removed.raw])
          : combinableWith(offered.value, others).some((t) => t.id === removed.templateId)
        if (!fits) {
          toast('移除的條件不能和現在的條件組合，無法復原', { tone: 'warning' })
          return
        }
        const restored = [...rows.value]
        restored.splice(Math.min(index, restored.length), 0, removed)
        rows.value = restored
      },
    },
  })
}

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
    extendedHours: extendedOn.value,
  }
}

/** The alert read back as one sentence, so the form can be checked before saving. */
const sentence = computed(() => {
  if (!valid.value) return null
  const alert = draft()
  const target = targetLabel(alert, store.groups.value, nameOf)
  const several = kind.value === 'group' || ids.value.length > 1
  const format = formatTargetOf(alert, members.value)
  return alertSentence(target, describeConditions(conditions.value, format), alert, several)
})
/** Why the button is off, in place of the sentence (the target picker speaks for itself). */
const invalidNote = computed(() => {
  if (!targetValid.value || valid.value) return null
  const index = rows.value.findIndex((row) => !rowValid(row))
  const row = rows.value[index]
  if (!row) return null
  const which = rows.value.length > 1 ? `第 ${index + 1} 個條件` : '條件'
  return numberOf(row) === null ? `${which}還沒有填數值` : `${which}的價格或量要大於 0`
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
    form.forget()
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
  form.forget()
  emit('back')
  if (removed) toast('已刪除提醒', { action: { label: '復原', run: () => store.restore(removed) } })
}

const label = 'flex h-8 items-center text-xs text-muted-foreground'
const hint = 'text-2xs text-subtle-foreground'
const field =
  'flex h-8 items-center gap-1 rounded-md border border-transparent bg-surface-sunken px-2.5 focus-within:border-ring focus-within:bg-surface'

// The toast floats above the action bar rather than over its buttons.
usePageFooterOffset(useTemplateRef<HTMLElement>('actionBar'))
</script>

<template>
  <article class="flex min-h-full flex-col">
    <!-- pt-2: the search bar is folded away here, as on the detail page. -->
    <PageHeader class="pt-2" :title="existing ? '編輯提醒' : '新增提醒'" @back="emit('back')">
      <template #subtitle>{{
        postClose
          ? '收盤後資料公布時檢查，成立時發出桌面通知'
          : '盤中每 30 秒檢查，Chrome 開著時才會通知'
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

        <!-- The conditions share the form's columns, closer together than the sections: 條件, then
             且 before each further one, read as the sentence at the bottom reads them. -->
        <div class="col-span-2 grid grid-cols-subgrid gap-y-3">
          <template v-for="(view, index) in views" :key="view.row.key">
            <span :class="label">{{ index === 0 ? '條件' : '且' }}</span>
            <div :ref="(el) => bindRow(view.row.key, el)" class="min-w-0 space-y-1.5">
              <div class="flex items-start gap-1">
                <!-- Two halves that wrap as wholes in a narrow panel: what (and which way), then
                     how much. -->
                <div
                  v-if="view.template && view.choice"
                  class="flex min-w-0 flex-1 flex-wrap gap-1.5"
                >
                  <!-- Sized by its content, so it wraps only when the menu's label and the switch
                       need it; in the narrowest panel the switch itself drops below a long label. -->
                  <div class="flex min-w-0 flex-[1_1_auto] flex-wrap items-center gap-1.5">
                    <SelectField
                      :model-value="view.choice.id"
                      :groups="view.choiceGroups"
                      :note="view.menuNote"
                      :label="rows.length > 1 ? `第 ${index + 1} 個條件` : '條件'"
                      class="min-w-28 flex-[1_1_auto]"
                      @update:model-value="pickChoice(index, $event)"
                    />
                    <SegmentedControl
                      v-if="view.choice.directions.length > 1"
                      :model-value="view.template.id"
                      :options="
                        view.choice.directions.map((d) => ({
                          value: d.template.id,
                          label: d.label,
                        }))
                      "
                      :label="rows.length > 1 ? `第 ${index + 1} 個條件的方向` : '方向'"
                      class="shrink-0 flex-nowrap"
                      @update:model-value="
                        pickDirection(
                          index,
                          view.choice.directions.find((d) => d.template.id === $event)!.template,
                        )
                      "
                    />
                  </div>
                  <div
                    v-if="view.template.param || view.template.input"
                    class="flex shrink-0 gap-1.5"
                  >
                    <SelectField
                      v-if="view.template.param"
                      :model-value="view.row.param"
                      :groups="view.paramGroups"
                      :label="view.template.param.label"
                      class="w-22 shrink-0"
                      @update:model-value="setParam(index, $event)"
                    />
                    <label v-if="view.template.input" :class="[field, 'w-24 shrink-0']">
                      <span v-if="view.comparator" class="text-xs text-muted-foreground">{{
                        view.comparator
                      }}</span>
                      <input
                        :ref="(el) => bindValueInput(view.row.key, el)"
                        :value="view.row.input"
                        type="number"
                        inputmode="decimal"
                        :min="view.template.input.unit === 'percent' ? undefined : 0"
                        step="any"
                        required
                        :aria-invalid="!view.valid"
                        class="h-full min-w-0 flex-1 bg-transparent text-right text-sm outline-none"
                        :aria-label="`${view.template.label} 的數值`"
                        @input="onValueInput(index, $event)"
                      />
                      <span v-if="view.suffix" class="text-xs text-muted-foreground">{{
                        view.suffix
                      }}</span>
                    </label>
                  </div>
                </div>
                <!-- Made by a newer version: shown as it reads, kept as it is. -->
                <p v-else class="flex h-8 min-w-0 flex-1 items-center truncate text-sm">
                  {{ describeConditions([conditionOf(view.row)]) }}
                </p>
                <Tooltip v-if="rows.length > 1" :text="`移除第 ${index + 1} 個條件`">
                  <button
                    type="button"
                    :aria-label="`移除第 ${index + 1} 個條件`"
                    class="grid size-8 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground"
                    @click="removeCondition(index)"
                  >
                    <X class="size-3.5" />
                  </button>
                </Tooltip>
              </div>
              <p :class="hint">
                {{
                  view.template?.hint ?? '這個條件由較新的版本建立，這裡無法修改，儲存時原樣保留。'
                }}
              </p>

              <p v-if="view.background" :class="hint">
                這個條件要和前幾次檢查的結果比較，所以這裡看不到目前的數值，盤中檢查時才會判斷。
              </p>
              <ul
                v-else-if="!many && evaluated.length > 0"
                :class="['space-y-0.5 text-xs', rows.length === 1 && 'pt-1']"
                :aria-label="rows.length > 1 ? `第 ${index + 1} 個條件目前的數值` : '目前的數值'"
              >
                <!-- The value keeps its one line; the name gives way, its hover whole. -->
                <li v-for="target in evaluated" :key="target.id" class="flex items-center gap-2">
                  <Tooltip :text="target.name">
                    <span class="min-w-0 flex-1 truncate text-muted-foreground">{{
                      target.name
                    }}</span>
                  </Tooltip>
                  <span
                    v-if="target.each[index]?.value != null"
                    :class="[
                      'shrink-0 whitespace-nowrap',
                      target.each[index]?.holds && 'font-medium',
                    ]"
                  >
                    <span class="text-2xs text-subtle-foreground">目前</span>
                    {{ target.each[index]?.value }}
                  </span>
                  <span v-if="target.each[index]?.holds" :class="[hint, 'shrink-0']">已符合</span>
                </li>
              </ul>
              <p v-else-if="rowSummary(index)" class="text-xs text-muted-foreground">
                {{ rowSummary(index) }}
              </p>
            </div>
          </template>

          <template
            v-if="
              addable ||
              previewSummary ||
              skipped.length > 0 ||
              alreadyMet ||
              waitingNames.length > 0
            "
          >
            <span />
            <div class="min-w-0 space-y-1.5">
              <div v-if="addable" class="flex flex-wrap items-center gap-x-2 gap-y-1">
                <button
                  ref="addButton"
                  type="button"
                  class="-ml-2 flex h-6 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
                  @click="addCondition"
                >
                  <Plus class="size-3" />加條件
                </button>
                <span :class="hint">全部成立才通知，最多 {{ MAX_CONDITIONS }} 個</span>
              </div>
              <p v-if="previewSummary" class="text-xs text-muted-foreground">
                {{ previewSummary }}
              </p>
              <p v-if="skipped.length > 0" :class="hint">
                {{ skipped.length }} 檔不適用{{
                  rows.length > 1 ? '其中的條件' : '這個條件'
                }}（例如指數沒有漲跌停），不會檢查。
              </p>
              <p v-if="waitingNames.length > 0" :class="hint">
                法人與融資的資料日不同，等資料到齊後一起判斷：{{
                  waitingNames.slice(0, 3).join('、')
                }}{{ waitingNames.length > 3 ? ` 等 ${waitingNames.length} 檔` : '' }}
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
          </template>
        </div>

        <span :class="label" class="h-6">頻率</span>
        <div class="min-w-0 space-y-1.5">
          <SegmentedControl
            v-model="repeat"
            :options="REPEATS.map((r) => ({ value: r, label: REPEAT_SHORT[r] }))"
            label="頻率"
          />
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

        <!-- US stocks only (ADR 0016): off by default, the owner's ruling. -->
        <template v-if="usStocks">
          <span :class="label" class="h-6">時段</span>
          <div class="min-w-0 space-y-1.5">
            <SegmentedControl
              :model-value="extendedOn ? 'extended' : 'regular'"
              :options="[
                { value: 'regular', label: '正規時段' },
                { value: 'extended', label: '含盤前、盤後與夜間', disabled: !extendable },
              ]"
              label="時段"
              @update:model-value="setExtended($event === 'extended')"
            />
            <p :class="hint">{{ sessionHint }}</p>
          </div>
        </template>
      </div>

      <div ref="actionBar" class="sticky bottom-0 space-y-2 border-t bg-background px-3 py-2">
        <p v-if="sentence" class="text-xs text-muted-foreground" aria-live="polite">
          {{ sentence }}
        </p>
        <p v-else-if="invalidNote" class="text-xs text-muted-foreground" aria-live="polite">
          {{ invalidNote }}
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
