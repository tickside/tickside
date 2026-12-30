<script setup lang="ts">
import { ChevronRight, Plus, TriangleAlert, X } from '@lucide/vue'
import { computed, nextTick, onMounted, shallowRef, useTemplateRef, watch } from 'vue'

import { shortDate } from '@/features/instrument-detail/chips/chips-format'
import { spaced } from '@/features/patterns/pattern-text'
import { describeFailure } from '@/queries/errors'
import { Button } from '@/ui/button'
import { usePageFooterOffset } from '@/ui/page/footer-offset'
import PageHeader from '@/ui/page/PageHeader.vue'
import SegmentedControl from '@/ui/segmented/SegmentedControl.vue'
import { toast } from '@/ui/toast/toast'

import { isUntold, missingOf, UNTOLD } from './company-data'
import ConditionItem from './ConditionItem.vue'
import { isTyped, moreAfter, nameOfRow, type ConditionRow } from './condition-rows'
import ExchangeOffer from './ExchangeOffer.vue'
import IndustryGrid from './IndustryGrid.vue'
import { industryGroups, shortIndustry } from './industries'
import { MARKET_OPTIONS, marketText } from './screen-choice'
import { asCondition, conditionText, isEqual, type ScreenCondition } from './screen-conditions'
import { companyBasis, companyDataText, findingText, stageWays, waysOut } from './screen-view'
import { useConditionCounts } from './use-condition-counts'
import { useConditionRows } from './use-condition-rows'
import { useScreening } from './use-screening'

/**
 * Every condition 選股 can ask for besides the shape (docs/plans/screening.md「條件頁」), by name:
 * pick first, and its numbers open in its own row. What is found is counted at the bottom with
 * every change.
 */
const emit = defineEmits<{ back: [] }>()
/** The rows on the page: what their counts take is fetched then, not before. */
const looking = shallowRef<readonly ScreenCondition[]>([])
const {
  conditions,
  required,
  bonuses,
  sort,
  stage,
  market,
  industries,
  wanted,
  likeName,
  screen,
  found,
  settled,
  has,
  loading,
  online,
  offer,
  sheetOffer,
  failures,
  empty,
} = useScreening(() => looking.value)
const { rows, toggle, change, add, settle, clear, putBack } = useConditionRows(conditions)

const [PICKED, INDUSTRY] = ['*', '產業']
const tab = shallowRef(PICKED)
const total = computed(() => conditions.value.length + Number(industries.value.length > 0))
const sections = [...new Set(rows.value.map(({ section }) => section))]
const pickedIn = (section: string) =>
  section === INDUSTRY
    ? industries.value.length
    : rows.value.filter((row) => row.section === section && row.picked).length
const tabs = computed(() => [
  { value: PICKED, label: '已選', count: total.value },
  ...[...sections, INDUSTRY].map((value) => ({ value, label: value, count: pickedIn(value) })),
])

// 已選 lists what was picked when it was opened: one let go stays in place, to be picked again.
const listed = shallowRef<ReadonlySet<string>>(new Set())
const keysPicked = () => new Set(rows.value.filter(({ picked }) => picked).map(({ key }) => key))
const root = useTemplateRef<HTMLElement>('root')
watch(
  tab,
  () => {
    settle()
    listed.value = keysPicked()
    root.value?.closest('main')?.scrollTo({ top: 0 })
  },
  { immediate: true },
)
onMounted(() => root.value?.closest('main')?.scrollTo({ top: 0 }))
const shown = computed(() =>
  rows.value.filter((row) =>
    tab.value === PICKED ? row.picked || listed.value.has(row.key) : row.section === tab.value,
  ),
)
watch(shown, (all) => (looking.value = all.map(({ condition }) => condition)), {
  immediate: true,
})
const countOf = useConditionCounts(
  () => shown.value.map(({ condition }) => condition),
  screen.result,
  (condition) => screen.countOf(asCondition(condition)),
  () => market.value,
  screen.companiesLoading,
)

/** Nothing comes while there is no network. */
const missing = (condition: ScreenCondition) => {
  const of = missingOf(condition, screen)
  return of === 'coming' && !online.value ? 'failed' : of
}
/** What some of the counts wait for; for what is picked already, it is told at the bottom. */
const coming = computed(() =>
  has.value && online.value && screen.companiesLoading.value.size > 0
    ? `正在載入${spaced(companyDataText([...screen.companiesLoading.value]))}`
    : undefined,
)

/** What else there is to add, a word on each. */
const offers = computed(() => [
  ...sections.map((section) => ({
    section,
    examples: rows.value.flatMap(({ key, preset, section: own }) =>
      own === section && preset && key.endsWith(':0') ? [conditionText(preset).name] : [],
    ),
  })),
  {
    section: INDUSTRY,
    examples: industryGroups(screen.industryNames.value).flatMap(({ names }) =>
      names.map(shortIndustry),
    ),
  },
])

const list = useTemplateRef<HTMLElement>('list')
/** One more average, on and ready to be given its days. */
async function addRow(feature: string) {
  const before = new Set(rows.value.map(({ key }) => key))
  add(feature)
  const added = rows.value.find(({ key }) => !before.has(key))
  await nextTick()
  const input = list.value?.querySelector<HTMLInputElement>(`[data-row="${added?.key}"] input`)
  input?.focus()
  input?.select()
}

const undoable = (text: string, undo: () => void) =>
  toast(text, { action: { label: '復原', run: undo } })
function letGo(row: ConditionRow) {
  toggle(row.key)
  undoable(`已取消「${nameOfRow(row)}」`, () => putBack([row.condition]))
}
/** Only what a second press would not bring back can be undone: the numbers typed. */
async function press(row: ConditionRow, i: number) {
  if (row.picked && isTyped(row)) letGo(row)
  else toggle(row.key)
  if (row.preset || !row.picked) return
  // Its row is gone: the keyboard goes on from the one that took its place.
  await nextTick()
  const boxes = list.value?.querySelectorAll<HTMLElement>('[role=checkbox]')
  ;(boxes?.[Math.min(i, boxes.length - 1)] ?? firstTab())?.focus()
}
function clearAll() {
  const [before, own] = [conditions.value, industries.value]
  clear()
  industries.value = []
  listed.value = new Set()
  undoable('已清掉全部條件', () => {
    putBack(before)
    industries.value = [...new Set([...own, ...industries.value])]
  })
  firstTab()?.focus()
}
const firstTab = () => root.value?.querySelector<HTMLElement>('[role=radio]')

const day = computed(() => screen.result.value.date)
const basis = computed(
  () =>
    companyBasis(
      tab.value,
      screen.companiesLatest.value,
      screen.sheets.latestOf(['institutional']),
    ) ?? (day.value ? `看 ${shortDate(day.value)} 的日 K 收盤` : '看日 K 收盤'),
)
const finding = computed(() =>
  findingText(wanted.value, likeName.value, required.value.length, stage.value),
)
const ORDERS = { turnover: '成交值', rise: '漲幅', fall: '跌幅' } as const
/** Also what 加分 does, for as long as there is any: said once here, not in every row. */
const asked = computed(() => {
  const ranks = sort.value === 'alike' ? '加分多的排前面' : `現在照${ORDERS[sort.value]}排`
  return [
    marketText(market.value),
    total.value > 0 ? `${total.value} 個條件` : '沒有其他條件',
    ...(bonuses.value.length > 0 ? [ranks] : []),
  ].join('，')
})
const untold = computed(() => isUntold(found.value, required.value, screen))
/** With nothing found: the one to let go of that gives the most. */
const wayOut = computed(() => {
  if (!empty.value || untold.value) return null
  const names = required.value.map((one) => conditionText(one).name)
  const ways = waysOut(screen.result.value, names, wanted.value, {
    narrowed: industries.value.length > 0,
    strict: false,
    patternCounts: null,
  })
  return (
    ways.find(({ kind }) => kind === 'condition' || kind === 'industry') ??
    stageWays(wanted.value.pattern, stage.value, screen.result.value.stages).at(-1) ??
    null
  )
})
async function takeWayOut() {
  const way = wayOut.value
  if (way?.kind === 'industry') {
    industries.value = []
    await focusBar()
  }
  if (way?.kind === 'stage') {
    stage.value = way.stage
    await focusBar()
  }
  if (way?.kind !== 'condition') return
  const one = required.value[way.index]!
  const row = rows.value.find(({ picked, condition }) => picked && isEqual(condition, one))
  if (row) letGo(row)
  await focusBar()
}
const bar = useTemplateRef<HTMLElement>('bar')
usePageFooterOffset(bar)
/** The way out is gone once taken, unless there is another. */
async function focusBar() {
  await nextTick()
  if (!bar.value?.contains(document.activeElement))
    bar.value?.querySelector<HTMLElement>('button:last-of-type')?.focus()
}
</script>

<template>
  <article ref="root" class="@container flex min-h-full flex-col">
    <PageHeader class="pt-2" title="選股條件" @back="emit('back')">
      <!-- Here, so that no row moves as the counts come in. -->
      <template #subtitle
        ><span class="truncate" role="status">{{ coming ?? basis }}</span></template
      >
    </PageHeader>
    <!-- In two lines: what the chart tells, then what the companies do; in one where there is room. -->
    <SegmentedControl
      v-model="tab"
      :options="tabs"
      label="條件分類"
      tight
      class="sticky top-[var(--page-header-height,0px)] z-[5] grid grid-cols-[repeat(6,auto)] justify-items-start gap-x-0 gap-y-0.5 bg-background px-2 pt-1 pb-2 @[22rem]:gap-x-0 @[22rem]:gap-y-0.5 @[24rem]:px-1 @[36rem]:flex @max-[24rem]:[&>button]:px-1"
    />

    <div
      ref="list"
      class="flex-1 pb-3 [&_button]:scroll-my-16 [&_input]:scroll-my-16"
      :aria-label="tab === PICKED ? '已選的條件' : tab"
      role="group"
    >
      <ExchangeOffer
        v-if="offer"
        :offer="offer"
        @agree="screen.fetchFromExchange"
        @retry="screen.retry"
      />
      <ExchangeOffer v-else-if="sheetOffer" :offer="sheetOffer" @agree="screen.sheets.agree" />
      <template v-else-if="!loading">
        <button
          v-for="failure in failures"
          :key="failure.key"
          type="button"
          class="flex w-full items-start gap-1 px-3 py-1.5 text-left text-xs text-muted-foreground"
          @click="screen.retry"
        >
          <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
          <span
            >{{ failure.text }} ·
            <span v-if="failure.retrying">重新載入中</span>
            <span v-else class="text-foreground underline underline-offset-2">重試</span></span
          >
        </button>
      </template>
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
          <span class="shrink-0">產業</span>
          <Button
            variant="ghost"
            size="sm"
            class="ml-auto min-w-0 shrink"
            :class="industries.length === 0 ? '-mr-1' : 'font-medium text-foreground'"
            @click="tab = INDUSTRY"
          >
            <span class="truncate">{{
              industries.length === 0 ? '全部產業' : industries.map(shortIndustry).join('、')
            }}</span
            ><ChevronRight class="size-3.5 shrink-0 text-subtle-foreground" />
          </Button>
          <Button
            v-if="industries.length > 0"
            variant="ghost"
            size="icon"
            class="-mr-1.5"
            aria-label="改回全部產業"
            @click="industries = []"
          >
            <X class="size-3.5" />
          </Button>
        </div>
      </template>

      <ul v-if="shown.length > 0">
        <template v-for="(row, i) in shown" :key="row.key">
          <ConditionItem
            :data-row="row.key"
            :row="row"
            :count="countOf(row.condition)"
            :loading="!settled"
            :missing="missing(row.condition)"
            @toggle="press(row, i)"
            @change="change(row.key, $event)"
          />
          <li
            v-if="tab !== PICKED && moreAfter(shown, i).length > 0"
            class="flex flex-wrap gap-x-1 px-1 pt-0.5 pb-3"
          >
            <Button
              v-for="{ feature, more } in moreAfter(shown, i)"
              :key="feature"
              variant="ghost"
              size="sm"
              @click="addRow(feature)"
            >
              <Plus class="size-3" />{{ more }}
            </Button>
          </li>
        </template>
      </ul>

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
          v-model="industries"
          :names="screen.industryNames.value"
          :counts="has ? screen.result.value.industries : null"
        />
      </template>

      <template v-if="tab === PICKED">
        <div v-if="total > 0" class="flex items-center gap-2 px-3 pt-1">
          <!-- Until there is one, nothing else on the page says that there are such. -->
          <p
            v-if="conditions.length > 0 && bonuses.length === 0"
            class="min-w-0 text-2xs text-subtle-foreground"
          >
            按「必要」可改成加分，只用來排先後
          </p>
          <Button variant="ghost" size="sm" class="-mr-2 ml-auto" @click="clearAll"
            >全部清掉</Button
          >
        </div>
        <section aria-label="加條件" class="pt-3">
          <h2 class="px-3 pb-1 text-sm font-medium">加條件</h2>
          <button
            v-for="more in offers"
            :key="more.section"
            type="button"
            class="flex h-8 w-full items-center gap-3 px-3 text-left transition-colors hover:bg-accent focus-visible:outline-offset-[-2px]"
            @click="tab = more.section"
          >
            <span class="w-14 shrink-0 text-xs whitespace-nowrap">{{ more.section }}</span>
            <span class="min-w-0 flex-1 truncate text-2xs text-subtle-foreground">{{
              more.examples.join('、')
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
        <p v-if="has && untold" class="truncate text-sm font-semibold">{{ UNTOLD }}</p>
        <p v-else-if="has" class="truncate text-sm text-muted-foreground">
          {{ settled ? '' : '目前 '
          }}<span class="font-semibold text-foreground">{{ found.toLocaleString('en-US') }} 檔</span
          >{{ finding }}
        </p>
        <p v-else class="truncate text-sm text-muted-foreground">
          {{
            loading?.text ??
            (offer || failures.length > 0 || !online ? '還沒有收盤資料' : '正在準備收盤資料')
          }}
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
          {{ asked }}
        </p>
      </div>
      <Button @click="emit('back')">看結果</Button>
    </div>
  </article>
</template>
