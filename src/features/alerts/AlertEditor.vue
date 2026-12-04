<script setup lang="ts">
import { Trash2, TriangleAlert } from '@lucide/vue'
import { computed, nextTick, ref, watch } from 'vue'

import { conditionsApply, METRICS } from '@/compute/alert-metrics'
import {
  buildCondition,
  TEMPLATE_CATEGORIES,
  TEMPLATES,
  templateOf,
  templatesFor,
  toInputValue,
  type AlertTemplate,
} from '@/compute/alert-templates'
import { conditionHolds } from '@/compute/alert-metrics'
import {
  AlertError,
  COOLDOWN_RANGE,
  DEFAULT_COOLDOWN_MINUTES,
  type AlertCondition,
  type AlertDraft,
  type AlertRepeat,
} from '@/domain/alerts'
import type { InstrumentId } from '@/domain/instrument'
import { marketOf } from '@/domain/market'
import { roundToTick } from '@/domain/tick'
import { useQuotes } from '@/queries/quotes'
import { useAlerts } from '@/stores/alerts'
import { cn } from '@/ui/cn'
import PageHeader from '@/ui/page/PageHeader.vue'
import { toast } from '@/ui/toast/toast'

import TargetPicker from './TargetPicker.vue'
import { instrumentName, previewValue, REPEAT_LABELS } from './text'

/**
 * Create or edit an alert (docs/plans/alerts-v2.md): what it watches, one condition chosen from
 * the template list with its number, and how often it may notify. The preview shows each
 * target's current value so a threshold can be checked against today's data, even after hours.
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
const param = ref<number | undefined>(undefined)
const repeat = ref<AlertRepeat>('once')
const cooldown = ref(DEFAULT_COOLDOWN_MINUTES)
/** Conditions past the first, kept as they are (the editor shows one; the model allows more). */
const extraConditions = ref<readonly AlertCondition[]>([])

const members = computed<InstrumentId[]>(() => {
  if (kind.value === 'instruments') return ids.value
  const group = store.groups.value.find((g) => g.id === groupId.value)
  return group ? [...group.items] : []
})
const quotes = useQuotes(() => members.value.slice(0, 50))
const quoteOf = (id: InstrumentId) => quotes.data.value[id]
const nameOf = (id: InstrumentId) => instrumentName(id, quoteOf(id)?.name)

// Picking instruments narrows the list to conditions that apply to all of them; a group keeps
// every template and skips the members a condition does not apply to.
const offered = computed(() =>
  kind.value === 'instruments' && ids.value.length > 0 ? templatesFor(ids.value) : [...TEMPLATES],
)
const template = computed<AlertTemplate>(
  () => offered.value.find((t) => t.id === templateId.value) ?? offered.value[0] ?? TEMPLATES[0]!,
)
const byCategory = computed(() =>
  TEMPLATE_CATEGORIES.map((category) => ({
    category,
    templates: offered.value.filter((t) => t.category === category),
  })).filter((section) => section.templates.length > 0),
)

function defaultInput(t: AlertTemplate): string {
  if (!t.input) return ''
  if (t.input.unit !== 'price') return String(t.input.default)
  // A threshold at the current price would hold at once: start one percent away, on a tick.
  const [only] = members.value
  const quote = members.value.length === 1 && only ? quoteOf(only) : undefined
  const base = quote ? (quote.price ?? quote.prevClose) : null
  if (!only || base === null || base === undefined) return ''
  return String(
    t.op === 'gte' ? roundToTick(only, base * 1.01, 'up') : roundToTick(only, base * 0.99, 'down'),
  )
}

function pick(t: AlertTemplate) {
  if (templateId.value === t.id && input.value !== '') return
  templateId.value = t.id
  input.value = defaultInput(t)
  param.value = t.param?.default
}

// Fill the form once: from the alert being edited, else with defaults (the price default needs
// the quote, which may arrive later).
let filled = false
watch(
  [existing, () => store.alerts.value.length],
  () => {
    if (filled) return
    const alert = existing.value
    if (props.alertId && !alert) return
    filled = true
    if (!alert) return pick(template.value)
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
      param.value = t.param ? (first.params?.[t.param.key] ?? t.param.default) : undefined
    }
    extraConditions.value = rest
    repeat.value = alert.repeat
    cooldown.value = alert.cooldownMinutes
    // The chosen condition may sit far down the list: bring it into view.
    void nextTick(() =>
      document.querySelector('[data-chosen-template]')?.scrollIntoView({ block: 'center' }),
    )
  },
  { immediate: true },
)
watch(
  () => quoteOf(members.value[0]!)?.prevClose,
  () => {
    if (!existing.value && template.value.input?.unit === 'price' && input.value === '') {
      input.value = defaultInput(template.value)
    }
  },
)
// The chosen template no longer applies to the picked instruments: fall back to the first.
watch(offered, (list) => {
  if (!list.some((t) => t.id === templateId.value) && list[0]) pick(list[0])
})

const number = computed(() => (input.value.trim() === '' ? null : Number(input.value)))
const condition = computed<AlertCondition>(() =>
  buildCondition(template.value, number.value, param.value),
)
const conditions = computed(() => [condition.value, ...extraConditions.value])

const inputValid = computed(
  () =>
    !template.value.input ||
    (number.value !== null && Number.isFinite(number.value) && number.value >= 0),
)
const targetValid = computed(() =>
  kind.value === 'instruments' ? ids.value.length > 0 : groupId.value !== null,
)
const valid = computed(() => inputValid.value && targetValid.value)

/** The volume unit when every target shares one (張 for Taiwan stocks, 口 for futures). */
const volumeUnit = computed(() => {
  const units = new Set(members.value.map((id) => marketOf(id).volumeUnit))
  return units.size === 1 ? [...units][0] : null
})

/** Members the condition cannot be checked for (e.g. an index in a group, for volume). */
const skipped = computed(() => members.value.filter((id) => !conditionsApply(conditions.value, id)))

const judgedByBackground = computed(() => METRICS.get(template.value.metric)?.needsHistory === true)
const PREVIEW_ROWS = 5
const preview = computed(() =>
  judgedByBackground.value
    ? []
    : members.value
        .filter((id) => !skipped.value.includes(id))
        .slice(0, PREVIEW_ROWS)
        .map((id) => {
          const quote = quoteOf(id)
          return {
            id,
            name: nameOf(id),
            value: quote ? previewValue(condition.value, quote) : '…',
            holds:
              quote !== undefined &&
              inputValid.value &&
              conditions.value.every((c) =>
                conditionHolds(c, { quote, history: [], now: Date.now() }),
              ),
          }
        }),
)
const alreadyMet = computed(() => preview.value.some((row) => row.holds))

const REPEATS: { id: AlertRepeat; hint: string }[] = [
  { id: 'once', hint: '每一檔通知一次後停止，可以再重新啟用' },
  { id: 'daily', hint: '每一檔每天最多通知一次，隔天自動繼續' },
  { id: 'rearm', hint: '條件要先不成立、再成立才通知，兩次之間至少間隔' },
]
const COOLDOWNS = [5, 10, 30, 60].filter((m) => m >= COOLDOWN_RANGE.min && m <= COOLDOWN_RANGE.max)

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

const sectionTitle = 'flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground'
// `relative`: the visually hidden radio must stay inside the scrolling page; positioned against
// the document it would make the window itself scroll when focused.
const option =
  'relative flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 hover:bg-accent has-checked:bg-accent has-focus-visible:outline-2 has-focus-visible:outline-ring'
const field =
  'flex h-8 items-center gap-1 rounded-md border border-transparent bg-surface-sunken px-2.5 focus-within:border-ring focus-within:bg-surface'
</script>

<template>
  <article class="flex min-h-full flex-col">
    <PageHeader :title="existing ? '編輯提醒' : '新增提醒'" @back="emit('back')">
      <template #subtitle>盤中每 30 秒檢查一次，條件成立時發出桌面通知</template>
    </PageHeader>

    <form class="flex-1" @submit.prevent="save">
      <section aria-labelledby="editor-target" class="border-t pb-3">
        <h2 id="editor-target" :class="sectionTitle">對象</h2>
        <TargetPicker
          v-model:kind="kind"
          v-model:ids="ids"
          v-model:group-id="groupId"
          class="px-3"
          :name-of="nameOf"
        />
      </section>

      <section aria-labelledby="editor-condition" class="border-t pb-3">
        <h2 id="editor-condition" :class="sectionTitle">條件</h2>
        <div class="space-y-3 px-3" role="radiogroup" aria-labelledby="editor-condition">
          <div v-for="section in byCategory" :key="section.category">
            <h3 class="px-2 pb-0.5 text-2xs text-subtle-foreground">{{ section.category }}</h3>
            <template v-for="t in section.templates" :key="t.id">
              <label :class="option" :data-chosen-template="t.id === template.id ? '' : undefined">
                <input
                  type="radio"
                  name="alert-template"
                  class="sr-only"
                  :value="t.id"
                  :checked="t.id === template.id"
                  @change="pick(t)"
                />
                <span class="min-w-0 flex-1">
                  <span class="block text-sm" :class="t.id === template.id && 'font-medium'">{{
                    t.label
                  }}</span>
                  <span class="block text-2xs text-subtle-foreground">{{ t.hint }}</span>
                </span>
              </label>
              <div v-if="t.id === template.id" class="space-y-2 px-2 pt-1 pb-2">
                <div v-if="t.input || t.param" class="flex items-center gap-2">
                  <label v-if="t.param" :class="[field, 'w-28 shrink-0']">
                    <select
                      v-model.number="param"
                      class="h-full min-w-0 flex-1 bg-transparent text-sm outline-none"
                      :aria-label="t.param.label"
                    >
                      <option v-for="m in t.param.options" :key="m" :value="m">{{ m }}</option>
                    </select>
                    <span class="text-xs text-muted-foreground">分鐘內</span>
                  </label>
                  <label v-if="t.input" :class="[field, 'flex-1']">
                    <span class="text-xs whitespace-nowrap text-muted-foreground">{{
                      t.label
                    }}</span>
                    <input
                      v-model="input"
                      type="number"
                      inputmode="decimal"
                      :min="t.input.unit === 'percent' ? undefined : 0"
                      step="any"
                      required
                      class="h-full min-w-0 flex-1 bg-transparent text-right text-sm outline-none"
                      :aria-label="t.label"
                    />
                    <span v-if="t.input.suffix" class="text-xs text-muted-foreground">{{
                      t.input.suffix
                    }}</span>
                    <span
                      v-else-if="t.input.unit === 'volume' && volumeUnit"
                      class="text-xs text-muted-foreground"
                      >{{ volumeUnit }}</span
                    >
                  </label>
                </div>

                <div v-if="preview.length > 0" class="space-y-0.5 text-xs">
                  <div v-for="row in preview" :key="row.id" class="flex items-center gap-2">
                    <span class="min-w-0 flex-1 truncate text-muted-foreground">{{
                      row.name
                    }}</span>
                    <span v-if="row.value !== null" :class="row.holds && 'font-medium'">
                      目前 {{ row.value }}
                    </span>
                    <span v-if="row.holds" class="text-2xs text-subtle-foreground">已符合</span>
                  </div>
                  <p
                    v-if="!judgedByBackground && members.length - skipped.length > PREVIEW_ROWS"
                    class="text-2xs text-subtle-foreground"
                  >
                    另有 {{ members.length - skipped.length - PREVIEW_ROWS }} 檔
                  </p>
                </div>
                <p v-if="judgedByBackground" class="text-2xs text-subtle-foreground">
                  這個條件要和前幾次檢查比較，只能在盤中由背景判斷。
                </p>
                <p v-if="skipped.length > 0" class="text-2xs text-subtle-foreground">
                  {{ skipped.length }} 檔不適用這個條件（例如指數沒有漲跌停），不會檢查。
                </p>
                <!-- Warning hue on the icon only: as 11 px text it is 2.7:1 on the light background. -->
                <p
                  v-if="alreadyMet"
                  class="flex items-start gap-1 text-2xs text-muted-foreground"
                  role="status"
                >
                  <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
                  目前已經符合，盤中下一次檢查（30 秒內）就會通知。
                </p>
              </div>
            </template>
          </div>
        </div>
      </section>

      <section aria-labelledby="editor-repeat" class="border-t pb-3">
        <h2 id="editor-repeat" :class="sectionTitle">頻率</h2>
        <div class="space-y-0.5 px-3" role="radiogroup" aria-labelledby="editor-repeat">
          <label v-for="r in REPEATS" :key="r.id" :class="option">
            <input
              v-model="repeat"
              type="radio"
              name="alert-repeat"
              class="sr-only"
              :value="r.id"
            />
            <span class="min-w-0 flex-1">
              <span class="block text-sm" :class="repeat === r.id && 'font-medium'">{{
                REPEAT_LABELS[r.id]
              }}</span>
              <span class="block text-2xs text-subtle-foreground">
                {{ r.hint }}
                <template v-if="r.id === 'rearm'">{{ cooldown }} 分鐘</template>
              </span>
            </span>
          </label>
          <label v-if="repeat === 'rearm'" :class="[field, 'mx-2 mt-1 w-40']">
            <span class="text-xs text-muted-foreground">間隔</span>
            <select
              v-model.number="cooldown"
              class="h-full min-w-0 flex-1 bg-transparent text-right text-sm outline-none"
              aria-label="最短間隔"
            >
              <option v-for="m in COOLDOWNS" :key="m" :value="m">{{ m }}</option>
            </select>
            <span class="text-xs text-muted-foreground">分鐘</span>
          </label>
        </div>
      </section>

      <div class="sticky bottom-0 flex items-center gap-2 border-t bg-background px-3 py-2">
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
          :class="
            cn(
              'h-8 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50',
            )
          "
        >
          {{ existing ? '儲存' : '新增提醒' }}
        </button>
      </div>
    </form>
  </article>
</template>
