<script setup lang="ts">
import { ChartCandlestick, List, PencilLine, TriangleAlert, Undo2, X } from '@lucide/vue'
import { useIntersectionObserver } from '@vueuse/core'
import { computed, nextTick, onBeforeUnmount, onMounted, shallowRef, useTemplateRef } from 'vue'

import { PATTERN_BY_ID } from '@tickside/core/compute/patterns/patterns'
import { changeRatio, type Quote } from '@tickside/core/domain/quote'
import { limitState } from '@tickside/core/compute/quote-metrics'
import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { MARKETS, taipeiDate } from '@tickside/core/domain/market'
import { isRescaled } from '@tickside/core/compute/stock-features/history'
import { shortDate } from '@/features/instrument-detail/chips/chips-format'
import { stampLabel } from '@/features/instrument-detail/stamps'
import HistoryFooter from '@/features/instrument-detail/chips/HistoryFooter.vue'
import {
  lengthText,
  levelHint,
  matchText,
  spaced,
  stageHint,
  stageText,
} from '@/features/patterns/pattern-text'
import { describeFailure } from '@/queries/errors'
import type { ScreenPeriod } from '@tickside/core/compute/screening/needs'
import type { ScreenRow } from '@tickside/core/compute/screening/result'
import { Button } from '@/ui/button'
import HelpTip from '@/ui/help/HelpTip.vue'
import ErrorState from '@/ui/loading/ErrorState.vue'
import Skeleton from '@/ui/loading/Skeleton.vue'
import SegmentedControl from '@/ui/segmented/SegmentedControl.vue'
import SelectField from '@/ui/select/SelectField.vue'
import { usePageMemory, usePageState } from '@/ui/page/page-memory'
import { formatCompact, formatPriceOf } from '@/ui/format'
import { toast } from '@/ui/toast/toast'
import Tooltip from '@/ui/tooltip/Tooltip'

import AddAll from './AddAll.vue'
import BasisLine from './BasisLine.vue'
import { isUntold, UNTOLD } from './company-data'
import ConditionSummary from './ConditionSummary.vue'
import DrawPad from './DrawPad.vue'
import ExchangeOffer from './ExchangeOffer.vue'
import { industriesText } from './industries'
import PatternPicker from './PatternPicker.vue'
import { marketText, PERIODS, SORTS, sortRows, spanNear, type Sort } from './screen-choice'
import { conditionText, isSame, type ScreenCondition } from './screen-conditions'
import { SCREEN_HELP } from './screen-help'
import {
  type BasisPart,
  bonusHint,
  bonusText,
  closestTitle,
  emptyStageTitle,
  emptyTitle,
  findingText,
  haltedText,
  LIST_STEP,
  listFooter,
  sortLabel,
  stageLabels,
  stageWays,
  unadjustedText,
  waysOut,
  type WayOut,
  lateText,
} from './screen-view'
import ScreenFlip from './ScreenFlip.vue'
import ScreenRows, { type ChartRow } from './ScreenRows.vue'
import { useLiveQuotes } from './use-live-quotes'
import { useScreening } from './use-screening'
import WaysOut from './WaysOut.vue'

/**
 * 選股: which stocks of the whole market look the way one wants, today (docs/plans/screening.md).
 * What is looked for is one panel on top, two rows until something is opened: the shape (picked,
 * drawn, or another stock's), and what else they must meet. What is found is right below it,
 * worked out again with every change.
 */
const emit = defineEmits<{
  /** `pattern`: the one looked for, if it was one. */
  open: [id: InstrumentId, period: ScreenPeriod, pattern?: string]
  /** To the page of every condition. */
  conditions: []
}>()

const {
  choice,
  conditions,
  required,
  bonuses,
  market,
  strictness,
  stage,
  stages,
  period,
  industries,
  sort,
  view,
  screen,
  choose,
  draw,
  clear,
  undo,
  canUndo,
  follow,
  live,
  line,
  padded,
  drawing,
  nearest,
  snapped,
  by,
  like,
  likeBars,
  likeLength,
  likeName,
  lookLike,
  spans,
  span,
  shape,
  wanted,
  has,
  unadjusted,
  online,
  loading,
  offer,
  sheetOffer,
  stockOffer,
  failures,
  settled,
  late,
  still,
  closest,
  found,
  listed,
  empty,
  directory,
  naming,
  labelOf,
  ...screening
} = useScreening()
const { result, patternCounts, filling, days, daysNeeded, failed, retry } = screen

/** Why the line of the stock looked like stays as it was: its own bars are not here. */
const likeStays = computed(() => {
  if (!like.value || likeBars.value || !has.value || loading.value?.long) return null
  const venue = venueOf(like.value.id)
  if (market.value !== 'all' && venue !== market.value) {
    const [own, other] = [MARKETS[venue].label, market.value === 'tse' ? '上市' : '上櫃']
    return `${likeName.value}是${own}股票，現在只看${other}，所以沿用原本的線`
  }
  return period.value === '60m'
    ? `${likeName.value}今天沒有成交或剛除權息，沒有可以比的 60 分 K，所以沿用原本的線`
    : `沒有${likeName.value}最近的 K 線，所以沿用原本的線`
})
// ── What else they must meet ───────────────────────────────────────────────────────────────

/** Where to look: all industries are the usual, so only those picked are worth the room. */
const scope = computed(() => [
  marketText(market.value),
  ...(industries.value.length === 0 ? [] : [industriesText(industries.value)]),
])
const nameOf = (one: ScreenCondition) => conditionText(one).name
const names = computed(() => required.value.map(nameOf))
const bonusNames = computed(() => bonuses.value.map(nameOf))
// What was pressed goes away with its row: the keyboard carries on from the conditions.
const root = useTemplateRef<HTMLElement>('root')
const carryOn = () =>
  nextTick(() =>
    root.value?.querySelector<HTMLElement>('[data-conditions]')?.focus({ preventScroll: true }),
  )
function remove(removed: ScreenCondition | undefined) {
  const index = conditions.value.findIndex((one) => one === removed)
  if (!removed || index < 0) return
  conditions.value = conditions.value.toSpliced(index, 1)
  void carryOn()
  toast(`已移除「${conditionText(removed).name}」`, {
    action: {
      label: '復原',
      run: () => {
        if (!conditions.value.some((one) => isSame(one, removed)))
          conditions.value = conditions.value.toSpliced(index, 0, removed)
      },
    },
  })
}

// ── What is found ──────────────────────────────────────────────────────────────────────────

const halted = computed(() =>
  has.value &&
  !settled.value &&
  days.value < daysNeeded.value &&
  !offer.value &&
  !screen.hoursError.value &&
  (!online.value || (!loading.value && failures.value.length > 0))
    ? haltedText(
        { days: days.value, need: daysNeeded.value, online: online.value },
        failed.value.map(({ error }) => describeFailure(error)),
      )
    : null,
)

function goOn() {
  screen.fetchFromExchange()
  void carryOn()
}

const day = computed(() => (result.value.date ? shortDate(result.value.date) : null))
/** Hourly bars run on into today, past the day whose closes are listed: as of when. */
const hoursAt = computed(() => {
  const at = screen.hoursAt.value
  return at === null ? '' : `（${stampLabel(at.getTime(), new Date())} 更新）`
})
/** Whose close the stages go by, to begin a sentence with. */
const lastText = computed(() =>
  period.value === '60m' ? '最新一根 60 分 K ' : `${day.value ?? ''} `,
)
/** What the prices are of, where that is a later day than the closes. */
const pricedDay = computed(() => {
  if (!pricedOn.value) return null
  return pricedOn.value === taipeiDate(new Date()) ? '今天' : shortDate(pricedOn.value)
})
const basis = computed(() => {
  const parts: BasisPart[] =
    shape.value && period.value === '60m'
      ? [
          {
            text: `走勢看 60 分 K${hoursAt.value}，`,
            runsOn: true,
          },
          { text: `${pricedOn.value ? '' : '股價和'}條件看 ${day.value} 收盤` },
        ]
      : [{ text: `${pricedOn.value ? '依 ' : ''}${day.value} 收盤` }]
  const priced = pricedDay.value
  if (priced) parts.push({ text: `股價是${priced === '今天' ? priced : ` ${priced} `}的` })
  if (shape.value && period.value === 'w') parts.push({ text: '條件看日 K' })
  if (late.value > 0)
    parts.push({
      text: lateText(late.value, day.value ?? ''),
      hint: '主力是一檔一檔公布的，有的比較晚。半小時後會再查一次，查到就會列進來',
    })
  const unknown = result.value.unknown - late.value
  if (settled.value && unknown > 0)
    parts.push({
      text: `另有 ${unknown.toLocaleString('en-US')} 檔資料不足`,
      hint: '上市不久，或當天沒有成交，看不出符不符合條件，所以沒有列入',
    })
  return parts
})
/** The day of the closes: all that has room beside the tools of a narrow list. */
const mainBasis = computed(() => basis.value.filter(({ text }) => text.includes('收盤')))
const moreBasis = computed(() => basis.value.filter((part) => !mainBasis.value.includes(part)))
const finding = computed(() =>
  findingText(wanted.value, likeName.value, required.value.length, stage.value),
)
/** Nothing found, but there is at other stages: those to go to. */
const toOtherStages = computed(() =>
  empty.value && !result.value.candidates
    ? stageWays(wanted.value.pattern, stage.value, result.value.stages)
    : [],
)
const untold = computed(() => isUntold(listed.value, required.value, screen))
const nothing = computed(() => {
  if (untold.value) return UNTOLD
  if (toOtherStages.value.length > 0)
    return emptyStageTitle(wanted.value.pattern, stage.value, result.value.stages)
  return closest.value
    ? closestTitle(listed.value)
    : emptyTitle(
        findingText(wanted.value, likeName.value, required.value.length),
        shape.value !== null && (required.value.length > 0 || industries.value.length > 0),
      )
})
/** The order is by the closes, while the changes listed are today's. */
const dayOfChange = (order: Sort) =>
  pricedOn.value && (order === 'rise' || order === 'fall') ? `${day.value} ` : ''
const sortOptions = computed(() => [
  {
    options: SORTS.filter((one) => one !== 'alike' || shape.value || bonuses.value.length > 0).map(
      (value) => ({
        value,
        label: `${dayOfChange(value)}${sortLabel(value, wanted.value, bonuses.value.length)}`,
      }),
    ),
  },
])
const stageOptions = computed(() => {
  const labels = stageLabels(wanted.value.pattern)
  const counts = result.value.stages
  const all = Object.values(counts).reduce((sum, own) => sum + own, 0)
  return [
    {
      options: stages.value.map((value) => ({
        value,
        label: labels[value],
        // Of the others nobody has asked what a stock at a time is asked.
        detail:
          result.value.candidates === null
            ? `${(value === 'all' ? all : counts[value]).toLocaleString('en-US')} 檔`
            : undefined,
      })),
    },
  ]
})
const sorting = computed({
  get: () =>
    sort.value === 'alike' && !shape.value && bonuses.value.length === 0 ? 'turnover' : sort.value,
  set: (next) => (sort.value = next),
})
const sorted = computed(() => sortRows(result.value.rows, sorting.value))

// The same object for the same stock: the list can then leave alone the rows it has (`v-memo`).
const made = computed(() => {
  void [market.value, period.value, directory.data.value, pricedOn.value, bonusNames.value]
  return new WeakMap<ScreenRow, { quote: Quote | undefined; row: ChartRow }>()
})
function rowOf(row: ScreenRow): ChartRow {
  const quote = quoteOf(row.id)
  const known = made.value.get(row)
  if (known && known.quote === quote) return known.row
  const own = makeRow(row, quote)
  made.value.set(row, { quote, row: own })
  return own
}
/** The last line: what was traded, or that the price above is not of the day the others are. */
function figureOf(turnover: number, quoted: boolean) {
  if (!pricedOn.value) return { turnover: formatCompact(turnover), turnoverHint: '成交值' }
  return quoted
    ? { turnover: formatCompact(turnover), turnoverHint: `${day.value} 的成交值` }
    : { turnover: `${day.value} 收盤`, turnoverHint: '還沒有更新的股價' }
}
function makeRow(row: ScreenRow, quote?: Quote): ChartRow {
  const { id, turnover, bars, match } = row
  const long = bars && match ? lengthText(bars.close.length, match, period.value) : ''
  const likeness = matchText(match)
  const own = match?.stage ?? null
  const level = own && formatPriceOf(id, own.price)
  // Hourly bars are of today themselves. Going ex today, the closes are not in today's money, which
  // the previous close quoted does not tell: it stays the last one traded.
  const later =
    quote?.price &&
    pricedDay.value &&
    period.value !== '60m' &&
    quote.prevClose === row.close &&
    !isRescaled(quote)
      ? { price: quote.price, day: pricedDay.value }
      : null
  const along = own && level ? stageText(own, level, period.value, later) : null
  const extras = row.bonuses.map((met, i) => ({ name: bonusNames.value[i] ?? '', met }))
  return {
    id,
    name: labelOf(id),
    price: quote?.price ?? row.close,
    changeRatio: quote ? changeRatio(quote) : row.change,
    limit: quote ? limitState(quote) : row.limit,
    ...figureOf(turnover, quote !== undefined),
    bars,
    match,
    likeness,
    stage: along?.text ?? '',
    stageHint: own && level ? stageHint(own, level, period.value, lastText.value) : '',
    far: along?.loud === false,
    levelHint: own && level ? levelHint(own, level) : '',
    bonuses: extras,
    bonus: bonusText(extras),
    bonusHint: bonusHint(extras),
    chartHint: match ? [`走了 ${long}`, likeness].filter(Boolean).join('，') : '最近的走勢',
    note: market.value === 'all' ? MARKETS[venueOf(id)].label : undefined,
  }
}

// ── The list, or one at a time ─────────────────────────────────────────────────────────────

const key = computed(() =>
  JSON.stringify([
    wanted.value,
    market.value,
    period.value,
    strictness.value,
    stage.value,
    conditions.value,
    industries.value,
    sorting.value,
  ]),
)
// Where the list was left, for the very same question; for another it starts from the top.
const visit = usePageMemory()
const place = usePageState<{ key: string; count: number; flipped: InstrumentId | null } | null>(
  'place',
  null,
)
const before = place.value?.key === key.value ? place.value : null
if (!before) visit.scroll = 0
const grown = shallowRef({ key: key.value, count: before?.count ?? LIST_STEP })
// While a line is pulled every step lists others: only as many as come first.
const count = computed(() =>
  grown.value.key === key.value && !live.value ? grown.value.count : LIST_STEP,
)
const listedRows = computed(() => sorted.value.slice(0, count.value))
const rows = computed(() => listedRows.value.map(rowOf))
const footer = computed(() => listFooter(rows.value.length, listed.value))
const more = () => (grown.value = { key: key.value, count: rows.value.length + LIST_STEP })
// Every row is on hand, so the list goes on by itself; the button is for the keyboard.
useIntersectionObserver(useTemplateRef<HTMLElement>('end'), (entries) => {
  if (entries.some((entry) => entry.isIntersecting) && footer.value.state === 'load') more()
})

/** By id, so that it stays when others come in before it. */
const flipped = shallowRef<InstrumentId | null>(before?.flipped ?? null)
const at = computed(() =>
  Math.max(
    0,
    sorted.value.findIndex(({ id }) => id === flipped.value),
  ),
)
// Below what it reads: with the result still at hand it asks for them right here.
const { pricedOn, quoteOf } = useLiveQuotes(
  () =>
    (view.value === 'chart' ? sorted.value.slice(at.value, at.value + 1) : listedRows.value).map(
      ({ id }) => id,
    ),
  () => result.value.date,
)
const flip = computed(() => {
  const row = sorted.value[at.value]
  return row ? rowOf(row) : null
})
const results = useTemplateRef<HTMLElement>('results')
const large = useTemplateRef<InstanceType<typeof ScreenFlip>>('large')
const scroller = () => root.value?.closest('main') ?? null
const VIEW_BUTTONS = [
  { value: 'list', label: '清單', icon: List },
  { value: 'chart', label: '大圖，一檔一檔看', icon: ChartCandlestick },
] as const
function show(next: 'list' | 'chart') {
  view.value = next
  if (next !== 'chart') return
  void nextTick(() => {
    results.value?.scrollIntoView({ block: 'start' })
    void large.value?.focus()
  })
}

function open(id: InstrumentId) {
  const { kind, pattern } = wanted.value
  emit('open', id, period.value, kind === 'pattern' ? pattern : undefined)
}
// Going through what was found means opening one and coming back: to the same place.
onBeforeUnmount(() => {
  place.value = {
    key: key.value,
    count: count.value,
    flipped: view.value === 'chart' ? (flip.value?.id ?? null) : null,
  }
})
/** Left for the page of the conditions: the keyboard is to be on them again on the way back. */
const away = usePageState('away', false)
function toConditions() {
  away.value = true
  emit('conditions')
}
onMounted(() => {
  if (!away.value) return
  away.value = false
  void carryOn()
})

function leaveLike() {
  screening.leaveLike()
  void carryOn()
}
function findAlike(id: InstrumentId) {
  const row = result.value.rows.find((one) => one.id === id)
  if (!row?.bars) return
  const length = spanNear(
    period.value,
    row.match ? row.bars.close.length - row.match.from : period.value === 'w' ? 26 : 60,
  )
  lookLike(id, row.bars, length)
  scroller()?.scrollTo({ top: 0 })
}

const allWays = computed(() =>
  waysOut(result.value, required.value.map(nameOf), wanted.value, {
    narrowed: industries.value.length > 0,
    strict: strictness.value !== 'loose',
    patternCounts: result.value.candidates === null ? patternCounts.value : null,
  }),
)
/** What comes nearest is as loose as it gets. */
const ways = computed(() => {
  // The pattern is there: only where to look for it is off, or a condition.
  if (toOtherStages.value.length > 0) {
    const others = allWays.value.filter(({ kind }) => kind === 'condition' || kind === 'industry')
    return [...toOtherStages.value, ...others]
  }
  return closest.value ? allWays.value.filter(({ kind }) => kind !== 'loosen') : allWays.value
})
function take(way: WayOut) {
  if (way.kind === 'condition') return remove(required.value[way.index])
  if (way.kind === 'conditions') return toConditions()
  void carryOn()
  if (way.kind === 'industry') industries.value = []
  else if (way.kind === 'stage') stage.value = way.stage
  else if (way.kind === 'loosen') strictness.value = 'loose'
  else choose(way.id)
}

/** For screen readers: the outcome, not every stock that comes in. */
const announcement = computed(() => {
  if (loading.value?.long) return '正在載入收盤資料'
  if (!settled.value || live.value) return ''
  return empty.value ? nothing.value : `${found.value} 檔${finding.value}`
})

/** The shape looked for as the menu shows it while closed. */
const looked = computed(() => {
  const { kind, pattern } = wanted.value
  if (kind === 'any') return { chosen: 'any', name: '不限型態', lines: [] }
  if (kind === 'like') return { chosen: null, name: `像${likeName.value}`, lines: [line.value] }
  if (kind === 'drawing')
    return { chosen: 'drawing', name: '我畫的線', lines: line.value.length > 0 ? [line.value] : [] }
  const { name, icon } = PATTERN_BY_ID.get(pattern)!
  return { chosen: pattern, name, lines: icon }
})
// What to know about the list, under its title; one that can be tried again is pressed as a whole.
const NOTE = 'flex w-full items-start gap-1 px-3 pb-1.5 text-left text-2xs text-muted-foreground'
const RETRY = 'text-foreground underline underline-offset-2'
</script>

<template>
  <section ref="root" aria-label="選股" class="@container">
    <p class="sr-only" aria-live="polite">{{ announcement }}</p>

    <div role="group" aria-label="要找什麼" class="space-y-2 px-3 pt-2">
      <div class="flex items-center gap-1.5">
        <PatternPicker
          v-model:strictness="strictness"
          v-bind="looked"
          :own="choice.points"
          :counts="has && result.candidates === null ? patternCounts : null"
          :counting="online && !offer && !screen.hoursError.value && result.candidates === null"
          :day="day"
          :staged="stage !== 'all'"
          class="-ml-2"
          @choose="choose"
        />
        <SelectField
          v-model="period"
          :groups="[{ options: PERIODS }]"
          label="看哪種 K 線"
          look="tool"
          class="shrink-0"
        />
        <Button
          variant="ghost"
          size="sm"
          class="ml-auto aria-expanded:bg-accent aria-expanded:font-medium aria-expanded:text-foreground aria-expanded:hover:bg-accent-hover"
          :aria-expanded="drawing"
          @click="drawing = !drawing"
        >
          <PencilLine class="size-3.5" />自己畫
        </Button>
      </div>

      <div v-if="drawing">
        <DrawPad
          :points="padded"
          :ghost="snapped ? nearest!.pattern.icon[0] : null"
          :bars="likeBars"
          :from="likeBars ? Math.max(0, likeBars.close.length - likeLength) : 0"
          @live="follow"
          @commit="draw"
        />
        <div class="mt-1 -mr-1.5 flex h-6 items-center gap-1">
          <template v-if="like">
            <Tooltip v-if="likeStays" :text="likeStays">
              <span class="min-w-0 truncate text-xs text-muted-foreground">沿用原本的線</span>
            </Tooltip>
            <span v-if="likeBars" class="shrink-0 text-xs text-muted-foreground">最近</span>
            <SegmentedControl
              v-if="likeBars"
              v-model="span"
              :options="spans"
              label="看最近多久"
              tight
              class="shrink-0 flex-nowrap"
            />
          </template>
          <SegmentedControl
            v-else-if="nearest"
            v-model="by"
            :options="[
              { value: 'own', label: '照我畫的' },
              { value: 'pattern', label: `照${spaced(nearest.pattern.name)}` },
            ]"
            label="比對方式"
            tight
            class="shrink-0 flex-nowrap"
          />
          <span v-else class="min-w-0 truncate text-2xs text-subtle-foreground">
            {{ padded.length > 0 ? '拖圓點修改，或重畫一條' : '也可以先選一個型態再改' }}
          </span>
          <span class="flex-1" />
          <Tooltip v-if="like" :text="`不找像${likeName}的了`">
            <Button
              variant="ghost"
              size="icon"
              :aria-label="`不找像${likeName}的了`"
              @click="leaveLike"
            >
              <X class="size-3.5" />
            </Button>
          </Tooltip>
          <template v-else>
            <Tooltip text="上一步">
              <Button
                variant="ghost"
                size="icon"
                aria-label="上一步"
                :disabled="!canUndo"
                @click="undo"
              >
                <Undo2 class="size-3.5" />
              </Button>
            </Tooltip>
            <Tooltip text="清掉重畫">
              <Button
                variant="ghost"
                size="icon"
                aria-label="清掉重畫"
                :disabled="padded.length === 0"
                @click="clear"
              >
                <X class="size-3.5" />
              </Button>
            </Tooltip>
          </template>
        </div>
      </div>

      <ConditionSummary
        data-conditions
        :scope="scope"
        :names="names"
        :bonuses="bonusNames"
        @click="toConditions"
      />
    </div>
    <button
      v-if="screen.industriesError.value && industries.length > 0"
      type="button"
      :class="NOTE"
      class="pt-1.5"
      @click="retry"
    >
      <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
      <span
        >產業資料沒有載入（{{ describeFailure(screen.industriesError.value) }}），先列全部產業 ·
        <span :class="RETRY">重試</span></span
      >
    </button>
    <p v-else-if="screen.awaitingIndustries.value" :class="NOTE" class="pt-1.5">
      正在載入產業資料，先列全部產業
    </p>

    <section aria-label="找到的股票">
      <div ref="results" class="flex min-h-8 items-center gap-0.5 px-3 pt-3 pb-1">
        <h2 class="min-w-0 text-sm text-muted-foreground">
          <span v-if="empty" class="font-semibold text-foreground"
            ><!-- Breaks after the comma, not within a name. -->
            <span v-for="part in nothing.split(/(?<=，)/)" :key="part" class="inline-block">{{
              part
            }}</span></span
          >
          <template v-else-if="has && !still && (settled || found > 0)">
            <span class="font-semibold text-foreground"
              >{{ settled ? '' : '目前 ' }}{{ found.toLocaleString('en-US') }} 檔</span
            >{{ finding }}
          </template>
          <template v-else>{{ finding }}的股票</template>
        </h2>
        <HelpTip v-if="shape" :help="SCREEN_HELP" />
        <span class="flex-1" />
        <AddAll v-if="found > 0" :ids="sorted.map(({ id }) => id)" />
      </div>

      <ExchangeOffer v-if="offer" :offer="offer" @agree="goOn" @retry="retry" />
      <ExchangeOffer v-else-if="sheetOffer" :offer="sheetOffer" @agree="screen.sheets.agree" />
      <ExchangeOffer v-else-if="stockOffer" :offer="stockOffer" @agree="screen.rows.agree" />
      <div v-else-if="loading" class="px-3 pb-2">
        <p class="text-xs" :class="loading.long ? 'font-medium' : 'text-muted-foreground'">
          {{ loading.text }}
        </p>
        <template v-if="loading.long">
          <div
            class="mt-1.5 h-1 overflow-hidden rounded-sm bg-border"
            role="progressbar"
            aria-label="載入收盤資料"
            :aria-valuenow="loading.long.done"
            :aria-valuemax="loading.long.total"
          >
            <div
              class="h-full bg-muted-foreground"
              :style="{ width: `${(loading.long.done / Math.max(1, loading.long.total)) * 100}%` }"
            />
          </div>
          <p v-if="loading.long.note" class="mt-1.5 text-2xs text-subtle-foreground">
            {{ loading.long.note }}
          </p>
        </template>
      </div>
      <component
        :is="online ? 'button' : 'p'"
        v-else-if="halted"
        :type="online ? 'button' : undefined"
        :class="NOTE"
        @click="online && retry()"
      >
        <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
        <span
          >{{ halted }}<template v-if="online"> · <span :class="RETRY">重試</span></template></span
        >
      </component>
      <button
        v-for="failure in settled ? failures : []"
        :key="failure.key"
        type="button"
        :class="NOTE"
        @click="retry"
      >
        <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
        <span
          >{{ failure.text }} ·
          <span v-if="failure.retrying">重新載入中</span>
          <span v-else :class="RETRY">重試</span></span
        >
      </button>
      <p v-if="has && unadjusted" :class="NOTE">
        <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
        {{ unadjustedText(filling.length > 0) }}
      </p>
      <p v-if="settled && screen.behind.value && !online" :class="NOTE">
        目前沒有網路，先用 {{ day }} 的收盤
      </p>
      <p v-if="settled && screen.awaiting.value" :class="NOTE">
        <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
        {{ shortDate(screen.awaiting.value) }} 的收盤還沒公布，先用 {{ day }} 的
      </p>

      <p v-if="settled && screen.awaitingSheets.value" :class="NOTE">
        {{ shortDate(screen.awaitingSheets.value) }} 的籌碼還沒公布，先看 {{ day }} 的
      </p>

      <WaysOut v-if="closest && ways.length > 0" :ways="ways" @take="take" />
      <BasisLine
        v-if="has && listed > 0 && moreBasis.length > 0"
        :parts="moreBasis"
        class="px-3 pb-1.5 @min-[25rem]:hidden"
      />
      <!-- The head of the list, as the other lists have theirs: what day it is of, and its tools. -->
      <div
        v-if="has"
        class="flex items-center gap-0.5 pr-1.5 pl-3"
        :class="listed > 0 ? 'sticky top-0 z-[1] min-h-8 border-y bg-background py-1' : 'pb-2'"
      >
        <BasisLine
          v-if="listed > 0"
          :parts="mainBasis"
          class="min-w-0 flex-1 @min-[25rem]:hidden"
        />
        <BasisLine
          :parts="basis"
          class="min-w-0 flex-1"
          :class="listed > 0 ? '@max-[25rem]:hidden' : ''"
        />
        <template v-if="listed > 0">
          <SelectField
            v-if="stages.length > 0"
            v-model="stage"
            :groups="stageOptions"
            label="走到哪個階段"
            look="tool"
            class="shrink-0"
          />
          <SelectField v-model="sorting" :groups="sortOptions" label="排序" look="tool" />
          <Tooltip v-for="option in VIEW_BUTTONS" :key="option.value" :text="option.label">
            <Button
              variant="ghost"
              size="icon"
              :aria-label="option.label"
              :aria-pressed="view === option.value"
              class="aria-pressed:bg-accent aria-pressed:text-foreground aria-pressed:hover:bg-accent-hover"
              @click="show(option.value)"
            >
              <component :is="option.icon" class="size-3.5" />
            </Button>
          </Tooltip>
        </template>
      </div>

      <WaysOut v-if="empty && !closest && !untold && ways.length > 0" :ways="ways" @take="take" />

      <ErrorState
        v-if="screen.hoursError.value"
        title="無法取得 60 分 K"
        :detail="describeFailure(screen.hoursError.value)"
        @retry="retry"
      />
      <template v-else-if="listed > 0 && !naming">
        <ScreenFlip
          v-if="view === 'chart' && flip"
          ref="large"
          :row="flip"
          :index="at"
          :total="listed"
          @go="flipped = sorted[$event]?.id ?? null"
          @open="open"
          @alike="findAlike"
        />
        <template v-else>
          <ScreenRows :rows="rows" @open="open" @alike="findAlike" />
          <div v-if="listed > LIST_STEP" ref="end">
            <HistoryFooter
              :state="footer.state"
              :status="footer.status"
              :load-label="footer.loadLabel"
              @load="more"
            />
          </div>
        </template>
      </template>
      <p v-else-if="still" class="border-t px-3 py-6 text-center text-xs text-muted-foreground">
        {{ likeName }}這段時間幾乎沒有起伏，比不出形狀，換長一點的時間看看
      </p>
      <ErrorState
        v-else-if="!has && !loading && !offer && failures.length > 0"
        title="無法取得每日收盤"
        :detail="failures.map(({ text }) => text).join('、')"
        @retry="retry"
      />
      <p
        v-else-if="!has && !online"
        class="border-t px-3 py-6 text-center text-xs text-muted-foreground"
      >
        目前沒有網路，連上後會開始載入收盤資料。
      </p>
      <ul
        v-else-if="!empty && !halted && !offer"
        class="divide-y"
        :class="listed === 0 && 'border-t'"
        role="status"
        aria-label="載入中"
      >
        <!-- In the columns of `ScreenRows`. -->
        <li
          v-for="n in 5"
          :key="n"
          class="grid h-16 grid-cols-[minmax(6.5rem,1fr)_minmax(0,2fr)_4rem] items-center gap-2 px-3"
          aria-hidden="true"
        >
          <div class="space-y-1.5">
            <Skeleton class="h-3.5 w-16" />
            <Skeleton class="h-2.5 w-10" />
          </div>
          <Skeleton class="h-11" />
          <div class="space-y-1.5">
            <Skeleton class="ml-auto h-3.5 w-12" />
            <Skeleton class="ml-auto h-2.5 w-10" />
          </div>
        </li>
      </ul>
    </section>
  </section>
</template>
