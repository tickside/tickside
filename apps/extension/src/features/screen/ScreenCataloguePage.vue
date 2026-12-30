<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'
import { computed, nextTick, shallowRef, useTemplateRef, watch } from 'vue'

import { shortDate } from '@/features/instrument-detail/chips/chips-format'
import { spaced } from '@/features/patterns/pattern-text'
import { describeFailure } from '@/queries/errors'
import { Button } from '@/ui/button'
import { usePageState } from '@/ui/page/page-memory'
import PageHeader from '@/ui/page/PageHeader.vue'
import SegmentedControl from '@/ui/segmented/SegmentedControl.vue'
import { toast } from '@/ui/toast/toast'
import Tooltip from '@/ui/tooltip/Tooltip'

import { askToAdjust, keepSection, sectionLeft } from './catalogue-visit'
import CandleIcon from './CandleIcon.vue'
import { missingOf } from './company-data'
import { cellsOf, isTyped, pickedIn, placeOf, putBack } from './condition-list'
import ConditionBar from './ConditionBar.vue'
import IndustryGrid from './IndustryGrid.vue'
import PickCell from './PickCell.vue'
import {
  asCondition,
  candleOf,
  catalogue,
  conditionText,
  type ScreenCondition,
} from './screen-conditions'
import { companyBasis, companyDataText } from './screen-view'
import { useConditionCounts } from './use-condition-counts'
import { useScreening } from './use-screening'

/**
 * Every condition there is, by name and two to a line with its opposite, to pick from. Nothing opens
 * among them: what was picked last is told at the bottom, and changed on the page this one is over.
 */
const props = defineProps<{ section?: string | undefined }>()
const emit = defineEmits<{ back: [] }>()

const INDUSTRY = '產業'
const sections = catalogue()
const names = [...sections.map(({ title }) => title), INDUSTRY]
const tab = usePageState(
  'section',
  names.find((one) => one === (props.section ?? sectionLeft())) ?? names[0]!,
)
/** Those on the page: what their counts take is fetched then, not before. */
const looking = shallowRef<readonly ScreenCondition[]>([])
const state = useScreening(() => looking.value)
const { conditions, market, industries, screen, has, settled, online } = state

const listed = computed(() => sections.find(({ title }) => title === tab.value))
/** With the numbers in use, which are what is counted. */
const cells = computed(() => (listed.value ? cellsOf(listed.value, conditions.value) : []))
watch(
  cells,
  (all) => (looking.value = all.flat().flatMap((cell) => (cell ? [cell.own ?? cell.entry] : []))),
  { immediate: true },
)

const tabs = computed(() =>
  names.map((name) => {
    const own = sections.find(({ title }) => title === name)
    const count = own ? pickedIn(own, conditions.value).length : industries.value.length
    return { value: name, label: name, count }
  }),
)
const root = useTemplateRef<HTMLElement>('root')
watch(tab, () => root.value?.closest('main')?.scrollTo({ top: 0 }))
// 產業 has a way of its own to get to.
watch(tab, (name) => name !== INDUSTRY && keepSection(name), { immediate: true })

const countOf = useConditionCounts(
  () => looking.value,
  screen.result,
  (condition) => screen.countOf(asCondition(condition)),
  () => market.value,
  screen.companiesLoading,
)
/** What a cell tells of how many stocks meet it: the figure, or why there is none. */
function tally(condition: ScreenCondition, picked: boolean) {
  const count = countOf(condition)
  const missing = missingOf(condition, screen)
  const { detail } = conditionText(condition)
  if (count !== undefined && count !== null)
    return { count: count.toLocaleString('en-US'), waiting: false, hint: detail }
  if (missing === 'coming' && online.value) return { count: '', waiting: true, hint: detail }
  if (count === undefined && missing === undefined)
    return { count: '', waiting: false, hint: detail }
  const why =
    count === undefined || missing === 'failed' || missing === 'coming'
      ? '資料沒有載入'
      : !picked
        ? '要更多天的資料，選了才會下載'
        : missing === 'offered'
          ? '資料還沒下載'
          : settled.value
            ? '資料不足'
            : '正在補資料'
  return { count: '–', waiting: false, hint: `${detail}。${why}` }
}
const rows = computed(() =>
  cells.value.map((group) =>
    group.map(
      (cell) =>
        cell && {
          entry: cell.entry,
          picked: cell.own !== undefined,
          name: conditionText(cell.own ?? cell.entry).name,
          candle: candleOf(cell.entry.feature),
          own: cell.own,
          ...tally(cell.own ?? cell.entry, cell.own !== undefined),
        },
    ),
  ),
)
const later = computed(() =>
  rows.value.flat().some((cell) => cell && !cell.picked && cell.hint.endsWith('選了才會下載')),
)

/** Picked last, for as long as it is: told at the bottom, with the way to change it. */
const last = usePageState<ScreenCondition | null>('last', null)
const told = computed(() => {
  const at = placeOf(conditions.value, last.value)
  const own = at === null ? undefined : conditions.value[at]
  return own ? { own, ...conditionText(own) } : null
})
function letGo(own: ScreenCondition) {
  const at = conditions.value.indexOf(own)
  const stayed = conditions.value.toSpliced(at, 1)
  if (told.value?.own === own) last.value = null
  conditions.value = stayed
  toast(`已拿掉「${conditionText(own).name}」`, {
    action: {
      label: '復原',
      run: () => (conditions.value = putBack(conditions.value, [own], { stayed, at })),
    },
  })
}
async function toggle(entry: ScreenCondition, own: ScreenCondition | undefined) {
  if (!own) {
    conditions.value = [...conditions.value, entry]
    last.value = entry
    return
  }
  // A second press would bring back the numbers it began with, or nothing at all.
  if (isTyped(own)) letGo(own)
  else {
    if (told.value?.own === own) last.value = null
    conditions.value = conditions.value.filter((one) => one !== own)
  }
  await nextTick()
  if (document.activeElement === document.body)
    [...(root.value?.querySelectorAll<HTMLElement>('[role=checkbox]') ?? [])].at(-1)?.focus()
}
function adjust(condition: ScreenCondition) {
  askToAdjust(condition)
  emit('back')
}

const basis = computed(() => {
  if (has.value && online.value && screen.companiesLoading.value.size > 0)
    return `正在載入${spaced(companyDataText([...screen.companiesLoading.value]))}`
  const { date } = screen.result.value
  const day = date && shortDate(date)
  if (tab.value === '規模')
    return `${day ? `市值用 ${day} 收盤算` : '市值用收盤算'}，股本看公司資料`
  return (
    companyBasis(
      tab.value,
      screen.companiesLatest.value,
      screen.sheets.latestOf(['institutional']),
    ) ?? (day ? `看 ${day} 的日 K 收盤` : '看日 K 收盤')
  )
})
</script>

<template>
  <article ref="root" class="@container flex min-h-full flex-col">
    <PageHeader class="pt-2" title="加條件" @back="emit('back')" />
    <!-- Columns of one width where there is room, so that the names line up and the whole of each can be pressed. -->
    <SegmentedControl
      v-model="tab"
      :options="tabs"
      label="條件分類"
      class="sticky top-[var(--page-header-height,0px)] z-[5] grid grid-cols-[1fr_1fr_1.2fr_1fr_1fr_1fr] gap-x-0 gap-y-0.5 bg-background px-2 pt-0.5 pb-1.5 @[22rem]:grid-cols-6 @[22rem]:px-1.5 [&>button]:h-7 [&>button]:px-1 [&>button]:text-left @[22rem]:[&>button]:px-1.5"
    />

    <div class="flex-1 pb-3 [&_button]:scroll-my-20" role="group" :aria-label="tab">
      <template v-if="listed">
        <div class="flex h-6 items-center gap-2 px-3 text-2xs text-subtle-foreground">
          <Tooltip :text="basis">
            <span class="min-w-0 flex-1 truncate" role="status">{{ basis }}</span>
          </Tooltip>
          <span class="shrink-0">單獨符合檔數</span>
        </div>
        <ul
          v-for="(group, g) in rows"
          :key="g"
          class="grid grid-cols-2 gap-x-2 gap-y-0.5 px-1.5 not-first-of-type:mt-3 @[39rem]:grid-cols-4"
        >
          <template v-for="(cell, i) in group" :key="i">
            <li v-if="cell" class="min-w-0">
              <PickCell
                :name="cell.name"
                :picked="cell.picked"
                :count="cell.count"
                :waiting="cell.waiting"
                :hint="cell.hint"
                @toggle="toggle(cell.entry, cell.own)"
              >
                <CandleIcon v-if="cell.candle" :pattern="cell.candle" class="-ml-0.5" />
              </PickCell>
            </li>
            <li v-else aria-hidden="true" />
          </template>
        </ul>
        <p v-if="later" class="px-3 pt-2 text-2xs text-subtle-foreground">
          「–」要更多天的資料，選了才會下載
        </p>
      </template>
      <template v-else>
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
    </div>

    <ConditionBar :state="state" action="完成" @done="emit('back')" @let-go="letGo">
      <div v-if="told" class="flex items-start gap-2 px-3 pb-1 text-xs leading-6">
        <p class="line-clamp-2 min-w-0 flex-1 py-0.5 leading-5 text-muted-foreground">
          <span class="mr-2 font-medium text-foreground">{{ told.name }}</span>{{ told.detail }}
        </p>
        <Button
          variant="ghost"
          size="sm"
          class="-mr-2 font-medium text-foreground"
          @click="adjust(told.own)"
          >調整</Button
        >
      </div>
    </ConditionBar>
  </article>
</template>
