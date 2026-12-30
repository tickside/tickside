<script setup lang="ts">
import { ChevronRight, Search, TriangleAlert, X } from '@lucide/vue'
import { refDebounced, useElementSize } from '@vueuse/core'
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue'

import { shortDate } from '@/features/instrument-detail/chips/chips-format'
import { spaced } from '@/features/patterns/pattern-text'
import { describeFailure } from '@/queries/errors'
import { Button } from '@/ui/button'
import { usePageFooterOffset } from '@/ui/page/footer-offset'
import { restoreScroll, usePageState } from '@/ui/page/page-memory'
import PageHeader from '@/ui/page/PageHeader.vue'
import { useOwnSearch } from '@/ui/page/search-key'
import SegmentedControl from '@/ui/segmented/SegmentedControl.vue'
import SelectField from '@/ui/select/SelectField.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import { another, cellsMatching, cellsOf, matches, pickedIn, type Cell } from './condition-list'
import ConditionBar from './ConditionBar.vue'
import ConditionCells from './ConditionCells.vue'
import ConditionItem from './ConditionItem.vue'
import ConditionNotices from './ConditionNotices.vue'
import ConditionTuner from './ConditionTuner.vue'
import { industryCells, shortIndustry } from './industries'
import IndustryGrid from './IndustryGrid.vue'
import PickCell from './PickCell.vue'
import { MARKET_OPTIONS, marketText } from './screen-choice'
import { catalogue, conditionText, type ScreenCondition } from './screen-conditions'
import { companyBasis, companyDataText } from './screen-view'
import { usePicked } from './use-picked'
import { useScreening } from './use-screening'
import { useTally } from './use-tally'

/**
 * What 選股 asks of a stock besides the shape, all on one page: those picked, one to a line and in
 * words, then every condition there is by kind, two to a line with its opposite. Whichever is on
 * the page, the ones picked are adjusted in the same place under it (`ConditionTuner`).
 */
const emit = defineEmits<{ back: [] }>()

const [PICKED, INDUSTRY] = ['已選', '產業']
const sections = catalogue()
const names = [PICKED, ...sections.map(({ title }) => title), INDUSTRY]

/** Those on the page: what their counts take is fetched then, not before. */
const looking = shallowRef<readonly ScreenCondition[]>([])
const state = useScreening(() => looking.value)
const { conditions, sort, market, industries, screen, has, loading, online, settingsHeight } = state
const picked = usePicked({ conditions, industries })
const { current, adjusted, turn } = picked
const tally = useTally(() => looking.value, state)

const root = useTemplateRef<HTMLElement>('root')
const find = (selector: string) => root.value?.querySelector<HTMLElement>(selector)

// Searching: in place of the title, over whichever kind is open, which is there again after it.
const searching = usePageState('searching', false)
const term = usePageState('term', '')
const settledTerm = refDebounced(term, 150)
/** Empty while nothing is looked for by name. */
const sought = computed(() =>
  searching.value && term.value.trim() ? settledTerm.value.trim() : '',
)
const field = useTemplateRef<HTMLInputElement>('field')
async function search() {
  searching.value = true
  await nextTick()
  field.value?.focus()
  field.value?.select()
}
useOwnSearch(() => void search())
function endSearch() {
  searching.value = false
  term.value = ''
}
async function leaveSearch() {
  endSearch()
  await nextTick()
  find('[data-search]')?.focus()
}
function onEscape(event: KeyboardEvent) {
  // Not this page's way back, nor the popup's way out (`navigation.ts`).
  event.preventDefault()
  // The input method's own: it takes back what is being composed.
  if (event.isComposing) return
  if (term.value) term.value = ''
  else void leaveSearch()
}

const section = usePageState('section', PICKED)
/** None is on while everything is searched; a press on any goes there. */
const tab = computed({
  get: () => (sought.value ? '' : section.value),
  set: (name) => {
    section.value = name
    endSearch()
  },
})
const tabs = computed(() =>
  names.map((name) => {
    const own = sections.find(({ title }) => title === name)
    const count = own
      ? pickedIn(own, conditions.value).length
      : name === INDUSTRY
        ? industries.value.length
        : conditions.value.length + Number(industries.value.length > 0)
    return { value: name, label: name, count }
  }),
)

/** With the numbers in use, which are what is counted. */
const cells = computed(() => {
  const own = sections.find(({ title }) => title === tab.value)
  return own ? cellsOf(own, conditions.value) : []
})
const hits = computed(() =>
  sought.value
    ? sections
        .map((own) => ({
          title: own.title,
          groups: cellsMatching(sought.value, own, conditions.value),
        }))
        .filter(({ groups }) => groups.length > 0)
    : [],
)
const industryCounts = computed(() =>
  // Of the others nobody has asked what a stock at a time is asked.
  has.value && screen.result.value.candidates === null ? screen.result.value.industries : null,
)
const industryHits = computed(() =>
  industryCells(
    sought.value
      ? [...screen.industryNames.value].filter((name) =>
          matches(sought.value, [name, shortIndustry(name)]),
        )
      : [],
    industries.value,
    industryCounts.value,
  ),
)
const cellsShown = computed(() =>
  [...cells.value, ...hits.value.flatMap(({ groups }) => groups)]
    .flat()
    .flatMap((cell) => (cell ? [cell] : [])),
)
watch(
  () =>
    tab.value === PICKED
      ? conditions.value
      : cellsShown.value.map(({ entry, own }) => own ?? entry),
  (all) => (looking.value = all),
  { immediate: true },
)
const later = computed(() =>
  cellsShown.value.some(({ entry, own }) => !own && tally(entry, false).later),
)

const askedOf = computed(() =>
  cellsShown.value.some(({ entry, own }) => tally(own ?? entry, own !== undefined).asked),
)

// The list scrolls by itself, between what is fixed over and under it.
const list = useTemplateRef<HTMLElement>('list')
const { height: listHeight } = useElementSize(list, undefined, { box: 'border-box' })
/** What the settings under it leave it at least (`min-h-28`). */
const LIST_LEAST = 112
const place = usePageState('place', 0)
let stopScroll = () => false
onMounted(() => {
  if (place.value > 0)
    stopScroll = restoreScroll(
      () => list.value,
      () => place.value,
    )
})
onBeforeUnmount(() => {
  // Left again before its content was back: the place stays what it was.
  if (!stopScroll()) place.value = list.value?.scrollTop ?? 0
})
watch([section, sought], () => list.value?.scrollTo({ top: 0 }))

const rowAt = (i: number) => root.value?.querySelectorAll<HTMLElement>('[data-condition]')[i]
watch([adjusted, turn], async ([i]) => {
  if (i === null) return
  // Once the settings have taken their room, which may be where it was.
  await nextTick()
  rowAt(i)?.scrollIntoView({ block: 'nearest' })
})
const focusSettings = () => find('#condition-settings button, #condition-settings input')?.focus()
/** `event`: by a key rather than the pointer, the keyboard goes on to what opened. */
async function adjust(i: number, event: MouseEvent) {
  picked.toggle(i)
  // Closed: the names under 已選 are gone with the settings.
  if (adjusted.value !== i) return keepFocus(() => find('[data-tune]'))
  if (event.detail > 0) return
  await nextTick()
  focusSettings()
}

/** What was pressed is gone: the keyboard goes on from what took its place. */
async function keepFocus(next: () => HTMLElement | null | undefined) {
  await nextTick()
  if (document.activeElement === document.body || !document.activeElement)
    (next() ?? find('[role=radio][data-state=checked]') ?? find('[data-done]'))?.focus()
}
function remove(i: number) {
  picked.remove(i)
  void keepFocus(() =>
    rowAt(Math.min(i, conditions.value.length - 1))?.querySelector<HTMLElement>('[data-remove]'),
  )
}
function toggle({ entry, own }: Cell) {
  if (own) picked.unpick(own)
  else picked.pick(entry)
  void keepFocus(() =>
    [...(list.value?.querySelectorAll<HTMLElement>('[role=checkbox]') ?? [])].at(-1),
  )
}
/** Another length of one that is there already, opened to be given the one that is meant. */
async function addMore(feature: string, event: MouseEvent) {
  const one = another(feature, conditions.value)
  if (!one) return
  picked.pick(one)
  picked.show(conditions.value.length - 1)
  await nextTick()
  // The settings may have taken their room: the way to add another, and above all what was added.
  find(`[data-more="${feature}"]`)?.scrollIntoView({ block: 'nearest' })
  const { name } = conditionText(one)
  ;[...(list.value?.querySelectorAll('[data-pick]') ?? [])]
    .find((cell) => cell.querySelector('[data-name]')?.textContent === name)
    ?.scrollIntoView({ block: 'nearest' })
  if (event.detail === 0) focusSettings()
}
const toggleIndustry = (name: string, on: boolean) =>
  (industries.value = on
    ? [...industries.value, name]
    : industries.value.filter((one) => one !== name))
function clear() {
  picked.clear()
  void keepFocus(() => null)
}

const markets = [
  { options: MARKET_OPTIONS.map(({ value }) => ({ value, label: marketText(value) })) },
]
const ORDERS = { turnover: '成交值', rise: '漲幅', fall: '跌幅' } as const
const order = computed(() => (sort.value === 'alike' ? null : ORDERS[sort.value]))

const basis = computed(() => {
  if (has.value && online.value && screen.companiesLoading.value.size > 0)
    return `正在載入${spaced(companyDataText([...screen.companiesLoading.value]))}`
  const { date } = screen.result.value
  const day = date && shortDate(date)
  if (tab.value === '規模')
    return `${day ? `市值用 ${day} 收盤算` : '市值用收盤算'}，股本看公司資料`
  return (
    companyBasis(tab.value, screen.companiesLatest.value, (sheet) =>
      screen.sheets.latestOf([sheet]),
    ) ?? (day ? `看 ${day} 的日 K 收盤` : '看日 K 收盤')
  )
})

const foot = useTemplateRef<HTMLElement>('foot')
usePageFooterOffset(foot)
</script>

<template>
  <article ref="root" class="@container flex h-full flex-col">
    <PageHeader class="shrink-0 pt-2" title="選股條件" @back="emit('back')">
      <template v-if="searching" #field>
        <label
          class="flex h-8 items-center gap-2 rounded-md border border-transparent bg-surface-sunken px-2.5 focus-within:border-ring focus-within:bg-surface"
        >
          <Search class="size-3.5 shrink-0 text-subtle-foreground" aria-hidden="true" />
          <input
            ref="field"
            v-model="term"
            type="text"
            class="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-subtle-foreground"
            placeholder="搜條件或產業"
            aria-label="搜條件或產業"
            @keydown.esc="onEscape"
          />
        </label>
      </template>
      <SelectField v-model="market" :groups="markets" label="市場" look="tool" class="shrink-0" />
      <Tooltip :text="searching ? '關閉搜尋' : '搜條件（/）'">
        <button
          type="button"
          :aria-label="searching ? '關閉搜尋' : '搜條件'"
          class="-ml-1 grid size-7 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground"
          data-search
          @click="searching ? leaveSearch() : search()"
        >
          <X v-if="searching" class="size-4" />
          <Search v-else class="size-4" />
        </button>
      </Tooltip>
    </PageHeader>
    <!-- Columns of one width where there is room, so that the names line up and the whole of each can be pressed. -->
    <SegmentedControl
      v-model="tab"
      :options="tabs"
      label="條件分類"
      class="grid shrink-0 grid-cols-[1.1fr_1fr_1fr_1.2fr_1fr_1fr] gap-x-0 gap-y-0.5 px-2 pt-0.5 pb-1.5 @[22rem]:grid-cols-6 @[22rem]:px-1.5 [&>button]:h-7 [&>button]:px-1 [&>button]:text-left @[22rem]:[&>button]:px-1.5"
    />

    <div
      ref="list"
      data-list
      class="scroll-y min-h-28 flex-1 scroll-pt-6 pb-3"
      role="group"
      :aria-label="sought ? `「${sought}」的搜尋結果` : tab"
    >
      <template v-if="sought">
        <div
          class="sticky top-0 z-[1] mb-1 flex h-6 items-center gap-2 border-b bg-background px-3 text-2xs text-subtle-foreground"
        >
          <span class="min-w-0 flex-1 truncate" role="status">{{
            hits.length + industryHits.length > 0
              ? `找到 ${cellsShown.length + industryHits.length} 個`
              : `找不到「${sought}」`
          }}</span>
          <span v-if="hits.length > 0" class="shrink-0">單獨符合檔數</span>
        </div>
        <p
          v-if="hits.length + industryHits.length === 0"
          class="px-3 py-1.5 text-xs text-muted-foreground"
        >
          換個說法，例如「外資」「季線」「殖利率」，或從上面的分類找
        </p>
        <section v-for="hit in hits" :key="hit.title" :aria-label="hit.title" class="pb-2">
          <h2 class="flex h-7 items-center px-3 text-xs font-medium text-muted-foreground">
            {{ hit.title }}
          </h2>
          <ConditionCells :groups="hit.groups" :tally="tally" @toggle="toggle" />
        </section>
        <section v-if="industryHits.length > 0" :aria-label="INDUSTRY">
          <div class="flex h-7 items-center justify-between px-3">
            <h2 class="text-xs font-medium text-muted-foreground">{{ INDUSTRY }}</h2>
            <span class="text-2xs text-subtle-foreground">符合其他條件的檔數</span>
          </div>
          <ul
            class="grid grid-cols-2 gap-x-1 gap-y-0.5 px-2 @[22rem]:gap-x-2 @[22rem]:px-1.5 @[34rem]:grid-cols-3"
          >
            <li v-for="{ industry, ...one } in industryHits" :key="industry" class="min-w-0">
              <PickCell
                v-bind="one"
                :waiting="loading !== null"
                @toggle="toggleIndustry(industry, !one.picked)"
              />
            </li>
          </ul>
        </section>
      </template>

      <template v-else-if="tab === PICKED">
        <template v-if="conditions.length + industries.length > 0">
          <p
            class="sticky top-0 z-[1] flex h-6 items-center justify-end border-b bg-background pr-8.5 pl-3 text-2xs text-subtle-foreground"
          >
            {{ conditions.length > 0 ? '單獨符合檔數' : '' }}
          </p>
          <ul aria-label="已選的條件">
            <ConditionItem
              v-for="(condition, i) in conditions"
              :key="i"
              data-condition
              :condition="condition"
              :tally="tally(condition, true)"
              :open="adjusted === i"
              @toggle="adjust(i, $event)"
              @remove="remove(i)"
            />
            <li
              v-if="industries.length > 0"
              class="flex items-center pr-1.5 transition-colors has-[[data-industries]:hover]:bg-accent"
            >
              <button
                type="button"
                data-industries
                class="flex min-w-0 flex-1 items-center gap-3 py-1.5 pl-3 text-left focus-visible:outline-offset-[-2px]"
                @click="tab = INDUSTRY"
              >
                <span class="min-w-0 flex-1">
                  <span class="flex h-5 items-center text-sm font-medium">{{ INDUSTRY }}</span>
                  <span class="block text-xs text-pretty text-muted-foreground">{{
                    industries.map(shortIndustry).join('、')
                  }}</span>
                </span>
                <ChevronRight class="size-3.5 shrink-0 text-subtle-foreground" aria-hidden="true" />
              </button>
              <Tooltip text="改回全部產業">
                <button
                  type="button"
                  aria-label="改回全部產業"
                  class="grid size-7 shrink-0 place-items-center rounded-md text-subtle-foreground transition-colors hover:bg-accent hover:text-foreground"
                  @click="(picked.clearIndustries(), keepFocus(() => null))"
                >
                  <X class="size-3.5" />
                </button>
              </Tooltip>
            </li>
          </ul>
          <div v-if="tabs[0]!.count! > 1" class="flex justify-end px-1.5 pt-1">
            <Button variant="ghost" size="sm" @click="clear">全部拿掉</Button>
          </div>
        </template>
        <div v-else class="px-3 py-1.5 text-xs text-muted-foreground">
          <p class="text-sm font-medium text-foreground">還沒有條件</p>
          <p class="mt-0.5">從上面的分類選，按一下就加入，下面會跟著算出剩幾檔。</p>
        </div>
      </template>

      <template v-else-if="tab !== INDUSTRY">
        <div
          class="sticky top-0 z-[1] mb-1 flex h-6 items-center gap-2 border-b bg-background px-3 text-2xs text-subtle-foreground"
        >
          <Tooltip :text="basis">
            <span class="min-w-0 flex-1 truncate" role="status">{{ basis }}</span>
          </Tooltip>
          <span class="shrink-0">單獨符合檔數</span>
        </div>
        <ConditionCells
          :groups="cells"
          :tally="tally"
          extendable
          @toggle="toggle"
          @more="addMore"
        />
      </template>

      <template v-else>
        <button
          v-if="screen.industriesError.value"
          type="button"
          class="flex w-full items-start gap-1 px-3 py-1.5 text-left text-xs text-muted-foreground hover:text-foreground"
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
          :counts="industryCounts"
          :waiting="loading !== null"
        />
      </template>
      <p v-if="later || askedOf" class="px-3 pt-2 text-2xs text-subtle-foreground">
        {{
          !askedOf
            ? '「–」要更多天的資料，選了才會下載'
            : later
              ? '「–」要更多資料，選了才會下載'
              : '「–」只查符合其他條件的股票，沒有單獨的檔數'
        }}
      </p>
    </div>

    <div ref="foot" class="flex min-h-0 flex-col">
      <!-- Over the settings: as they come and go, those stay where they are. -->
      <ConditionNotices
        :state="state"
        @let-go="remove(conditions.indexOf($event))"
        @taken="keepFocus(() => find('[data-done]'))"
      />
      <ConditionTuner
        v-model:height="settingsHeight"
        :conditions="conditions"
        :adjusted="adjusted"
        :current="current"
        :turn="turn"
        :order="order"
        :listed="tab === PICKED"
        :room="listHeight - LIST_LEAST"
        @toggle="adjust"
        @close="picked.close"
        @change="picked.change"
      />
      <ConditionBar :state="state" @done="emit('back')" />
    </div>
  </article>
</template>
