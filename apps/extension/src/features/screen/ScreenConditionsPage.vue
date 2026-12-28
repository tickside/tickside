<script setup lang="ts">
import { ChevronRight, Plus, TriangleAlert, X } from '@lucide/vue'
import { computed, nextTick, onMounted, shallowRef, useTemplateRef, watch } from 'vue'

import { shortDate } from '@/features/instrument-detail/chips/chips-format'
import { describeFailure } from '@/queries/errors'
import { Button } from '@/ui/button'
import { usePageFooterOffset } from '@/ui/page/footer-offset'
import PageHeader from '@/ui/page/PageHeader.vue'
import SegmentedControl from '@/ui/segmented/SegmentedControl.vue'
import { toast } from '@/ui/toast/toast'

import CandleGrid from './CandleGrid.vue'
import ConditionItem from './ConditionItem.vue'
import { conditionOf, isCandle, type ConditionRow } from './condition-rows'
import IndustryGrid from './IndustryGrid.vue'
import { industryGroups, shortIndustry } from './industries'
import { MARKET_OPTIONS, marketText } from './screen-choice'
import { asCondition, conditionText, isSame } from './screen-conditions'
import { findingText, waysOut } from './screen-view'
import { useConditionCounts } from './use-condition-counts'
import { useConditionRows } from './use-condition-rows'
import { useScreening } from './use-screening'

/**
 * Every condition 選股 can ask for besides the shape (docs/plans/screening.md「條件頁」): a row
 * each, with its numbers in it, always in the same place. What is found is counted at the bottom
 * with every change.
 */
const emit = defineEmits<{ back: [] }>()
const {
  conditions,
  market,
  industry,
  wanted,
  likeName,
  screen,
  found,
  settled,
  has,
  loading,
  empty,
} = useScreening()
const { rows, pick, change, add, candlesWithin, clear, putBack } = useConditionRows(conditions)

const [PICKED, INDUSTRY] = ['*', '產業']
const tab = shallowRef(PICKED)
const total = computed(() => conditions.value.length + (industry.value === null ? 0 : 1))
const sections = [...new Set(rows.value.map(({ section }) => section))]
const pickedIn = (section: string) =>
  section === INDUSTRY
    ? Number(industry.value !== null)
    : rows.value.filter((row) => row.section === section && row.picked !== null).length
const tabs = computed(() => [
  { value: PICKED, label: '已選', count: total.value },
  ...[...sections, INDUSTRY].map((value) => ({ value, label: value, count: pickedIn(value) })),
])

// 已選 lists what was picked when it was opened: one let go stays in place, to be picked again.
const listed = shallowRef<ReadonlySet<string>>(new Set())
const keysPicked = () =>
  new Set(rows.value.filter((row) => row.picked !== null).map(({ key }) => key))
const root = useTemplateRef<HTMLElement>('root')
watch(
  tab,
  () => {
    listed.value = keysPicked()
    root.value?.closest('main')?.scrollTo({ top: 0 })
  },
  { immediate: true },
)
onMounted(() => root.value?.closest('main')?.scrollTo({ top: 0 }))
const shown = computed(() =>
  rows.value.filter((row) =>
    tab.value === PICKED
      ? row.picked !== null || listed.value.has(row.key)
      : row.section === tab.value,
  ),
)
const candles = computed(() => shown.value.filter(isCandle))
const others = computed(() => shown.value.filter((row) => !isCandle(row)))
const kindOf = ({ key }: ConditionRow) => key.split(':')[0]
const endsKind = (row: ConditionRow, i: number) =>
  tab.value !== PICKED &&
  row.several &&
  (!others.value[i + 1] || kindOf(others.value[i + 1]!) !== kindOf(row))

const countOf = useConditionCounts(
  () => shown.value.flatMap(({ sides }) => sides.map(({ condition }) => condition)),
  screen.result,
  (condition) => screen.countOf(asCondition(condition)),
)

/** What else there is to add, a word on each. */
const offers = computed(() => [
  ...sections.map((section) => ({
    section,
    examples: rows.value
      .filter((row) => row.section === section && row.key.endsWith(':0'))
      .map(({ sides }) => conditionText(sides[0]!.condition).name),
  })),
  {
    section: INDUSTRY,
    examples: industryGroups(screen.industryNames.value).flatMap(({ names }) =>
      names.map(shortIndustry),
    ),
  },
])

const list = useTemplateRef<HTMLElement>('list')
async function addRow(row: ConditionRow) {
  const before = new Set(rows.value.map(({ key }) => key))
  add(row.key)
  const added = rows.value.find(({ key }) => !before.has(key))
  await nextTick()
  const input = list.value?.querySelector<HTMLInputElement>(`[data-row="${added?.key}"] input`)
  input?.focus()
  input?.select()
}

const undoable = (text: string, undo: () => void) =>
  toast(text, { action: { label: '復原', run: undo } })
function letGo(row: ConditionRow) {
  const removed = conditionOf(row)!
  pick(row.key, row.picked!)
  undoable(`已移除「${conditionText(removed).name}」`, () => putBack([removed]))
}
/** The keyboard goes on from what comes next, or else from the top of the list. */
async function remove(row: ConditionRow, i: number) {
  letGo(row)
  listed.value = keysPicked()
  await nextTick()
  const buttons = list.value?.querySelectorAll<HTMLElement>('[aria-label^="移除"]')
  ;(buttons?.[Math.min(i, buttons.length - 1)] ?? firstTab())?.focus()
}
function clearAll() {
  const [before, own] = [conditions.value, industry.value]
  clear()
  industry.value = null
  listed.value = new Set()
  undoable('已清掉全部條件', () => {
    putBack(before)
    industry.value ??= own
  })
  firstTab()?.focus()
}
const firstTab = () => root.value?.querySelector<HTMLElement>('[role=radio]')

const day = computed(() => screen.result.value.date)
const finding = computed(() => findingText(wanted.value, likeName.value, conditions.value.length))
/** With nothing found: the one to let go of that gives the most. */
const wayOut = computed(() => {
  if (!empty.value) return null
  const names = conditions.value.map((one) => conditionText(one).name)
  const ways = waysOut(screen.result.value, names, wanted.value, {
    industry: industry.value,
    strict: false,
    patternCounts: null,
  })
  return ways.find(({ kind }) => kind === 'condition' || kind === 'industry') ?? null
})
function takeWayOut() {
  const way = wayOut.value
  if (way?.kind === 'industry') industry.value = null
  if (way?.kind !== 'condition') return
  const one = conditions.value[way.index]!
  const row = rows.value.find((own) => {
    const condition = conditionOf(own)
    return condition && isSame(condition, one)
  })
  if (row) letGo(row)
}
usePageFooterOffset(useTemplateRef<HTMLElement>('bar'))
</script>

<template>
  <article ref="root" class="@container flex min-h-full flex-col">
    <PageHeader class="pt-2" title="選股條件" @back="emit('back')">
      <template #subtitle>{{ day ? `看 ${shortDate(day)} 的日 K 收盤` : '看日 K 收盤' }}</template>
    </PageHeader>
    <SegmentedControl
      v-model="tab"
      :options="tabs"
      label="條件分類"
      tight
      class="sticky top-[var(--page-header-height,0px)] z-[5] bg-background px-3 pt-1 pb-2 @[22rem]:gap-0.5"
    />

    <div
      ref="list"
      class="flex-1 pb-3 [&_button]:scroll-my-16 [&_input]:scroll-my-16"
      :aria-label="tab === PICKED ? '已選的條件' : tab"
      role="group"
    >
      <template v-if="tab === PICKED">
        <div class="flex min-h-9 items-center gap-2 px-3 text-sm text-muted-foreground">
          市場
          <SegmentedControl
            v-model="market"
            :options="MARKET_OPTIONS"
            label="市場"
            class="ml-auto"
          />
        </div>
        <div class="flex min-h-9 items-center gap-2 px-3 text-sm text-muted-foreground">
          產業
          <Button
            variant="ghost"
            size="sm"
            class="ml-auto"
            :class="industry === null ? '-mr-1' : 'font-medium text-foreground'"
            @click="tab = INDUSTRY"
          >
            {{ industry ?? '全部產業' }}<ChevronRight class="size-3.5 text-subtle-foreground" />
          </Button>
          <Button
            v-if="industry !== null"
            variant="ghost"
            size="icon"
            class="-mr-1.5"
            aria-label="改回全部產業"
            @click="industry = null"
          >
            <X class="size-3.5" />
          </Button>
        </div>
      </template>

      <ul v-if="others.length > 0">
        <template v-for="(row, i) in others" :key="row.key">
          <ConditionItem
            :data-row="row.key"
            :row="row"
            :count-of="countOf"
            :removable="tab === PICKED"
            @pick="pick(row.key, $event)"
            @change="change(row.key, $event)"
            @remove="remove(row, i)"
          />
          <li v-if="endsKind(row, i)" class="px-1 pb-1">
            <Button variant="ghost" size="sm" @click="addRow(row)">
              <Plus class="size-3" />再加一條
            </Button>
          </li>
        </template>
      </ul>
      <CandleGrid
        v-if="candles.length > 0"
        :rows="candles"
        :count-of="countOf"
        @pick="pick($event)"
        @within="candlesWithin"
      />

      <template v-if="tab === INDUSTRY">
        <button
          v-if="screen.industriesError.value"
          type="button"
          class="flex w-full items-start gap-1 px-3 py-1.5 text-left text-xs text-muted-foreground"
          @click="screen.retry"
        >
          <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
          <span
            >產業資料沒有載入（{{ describeFailure(screen.industriesError.value) }}） ·
            <span class="text-foreground underline underline-offset-2">重試</span></span
          >
        </button>
        <p
          v-else-if="screen.industryNames.value.size === 0"
          class="px-3 py-1.5 text-xs text-muted-foreground"
        >
          正在載入產業資料
        </p>
        <IndustryGrid
          v-model="industry"
          :names="screen.industryNames.value"
          :counts="has ? screen.result.value.industries : null"
        />
      </template>

      <template v-if="tab === PICKED">
        <div v-if="total > 0" class="flex justify-end px-3 pt-1">
          <Button variant="ghost" size="sm" class="-mr-2" @click="clearAll">全部清掉</Button>
        </div>
        <section aria-label="加條件" class="pt-3">
          <h2 class="px-3 pb-1 text-sm font-medium">加條件</h2>
          <button
            v-for="offer in offers"
            :key="offer.section"
            type="button"
            class="flex h-8 w-full items-center gap-3 px-3 text-left transition-colors hover:bg-accent focus-visible:outline-offset-[-2px]"
            @click="tab = offer.section"
          >
            <span class="w-14 shrink-0 text-xs whitespace-nowrap">{{ offer.section }}</span>
            <span class="min-w-0 flex-1 truncate text-2xs text-subtle-foreground">{{
              offer.examples.join('、')
            }}</span>
            <ChevronRight class="size-3.5 shrink-0 text-subtle-foreground" aria-hidden="true" />
          </button>
        </section>
      </template>
    </div>

    <div
      ref="bar"
      class="sticky bottom-0 z-[5] flex items-center gap-2 border-t bg-background px-3 py-2"
    >
      <div class="min-w-0 flex-1" aria-live="polite">
        <p v-if="has" class="truncate text-sm text-muted-foreground">
          {{ settled ? '' : '目前 '
          }}<span class="font-semibold text-foreground">{{ found.toLocaleString('en-US') }} 檔</span
          >{{ finding }}
        </p>
        <p v-else class="truncate text-sm text-muted-foreground">
          {{ loading?.text ?? '正在準備收盤資料' }}
        </p>
        <button
          v-if="wayOut"
          type="button"
          class="-mx-1 flex h-5 max-w-full items-center rounded-sm px-1 text-2xs font-medium transition-colors hover:bg-accent"
          @click="takeWayOut"
        >
          <span class="truncate">{{ wayOut.text }}</span>
        </button>
        <p v-else class="flex h-5 items-center truncate text-2xs text-subtle-foreground">
          {{ marketText(market) }}，{{ total > 0 ? `${total} 個條件` : '沒有其他條件' }}
        </p>
      </div>
      <Button @click="emit('back')">看結果</Button>
    </div>
  </article>
</template>
