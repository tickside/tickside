<script setup lang="ts">
import {
  ChartCandlestick,
  ChevronDown,
  ChevronRight,
  List,
  Plus,
  TriangleAlert,
  Undo2,
  X,
} from '@lucide/vue'
import { refDebounced, useIntersectionObserver, useOnline, useThrottleFn } from '@vueuse/core'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, nextTick, ref, shallowRef, useTemplateRef, watch } from 'vue'

import type { Bars } from '@tickside/core/compute/patterns/bars'
import type { Drawing } from '@tickside/core/compute/patterns/outline'
import {
  chartOf,
  drawingOf,
  PATTERN_BY_ID,
  PATTERNS,
  recognise,
} from '@tickside/core/compute/patterns/patterns'
import type { Shape } from '@tickside/core/compute/patterns/search'
import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { MARKETS } from '@tickside/core/domain/market'
import type { RankingMarket } from '@tickside/core/domain/ranking'
import {
  formatRemaining,
  formatYi,
  shortDate,
} from '@/features/instrument-detail/chips/chips-format'
import { CHIPS_MORE } from '@/features/instrument-detail/chips/grid'
import HistoryFooter from '@/features/instrument-detail/chips/HistoryFooter.vue'
import { addItems } from '@/features/watchlist/batch-actions'
import CurrentGroupPicker from '@/features/watchlist/CurrentGroupPicker.vue'
import { describeFailure } from '@/queries/errors'
import { useKnownNames } from '@/queries/known-names'
import { seedProgress } from '@/queries/market-seed'
import { useScreen, type ScreenRow } from '@/queries/screen'
import { useWatchlist } from '@/stores/watchlist'
import { Button } from '@/ui/button'
import { cn } from '@/ui/cn'
import HelpTip from '@/ui/help/HelpTip.vue'
import ErrorState from '@/ui/loading/ErrorState.vue'
import Skeleton from '@/ui/loading/Skeleton.vue'
import SegmentedControl from '@/ui/segmented/SegmentedControl.vue'
import SelectField from '@/ui/select/SelectField.vue'
import { toast } from '@/ui/toast/toast'
import Tooltip from '@/ui/tooltip/Tooltip'

import DrawPad from './DrawPad.vue'
import PatternIcon from './PatternIcon.vue'
import PatternPicker from './PatternPicker.vue'
import { mainTurns } from './drawing'
import { recallPlace, rememberPlace } from './place'
import {
  patternShape,
  PERIODS,
  SORTS,
  sortRows,
  spanNear,
  SPANS,
  STRICTNESS,
  type Choice,
} from './screen-choice'
import { asCondition, conditionText, isSame, type ScreenCondition } from './screen-conditions'
import { SCREEN_HELP } from './screen-help'
import {
  closestTitle,
  emptyTitle,
  findingText,
  haltedText,
  lengthText,
  LIST_STEP,
  listFooter,
  loadingOf,
  matchText,
  sortLabel,
  spaced,
  unadjustedText,
  waysOut,
  type WayOut,
} from './screen-view'
import ScreenCatalogue from './ScreenCatalogue.vue'
import ScreenConditions from './ScreenConditions.vue'
import ScreenFlip from './ScreenFlip.vue'
import ScreenRows, { type ChartRow } from './ScreenRows.vue'
import { useScreenState } from './use-screen-state'

/**
 * 選股: which stocks of the whole market look the way one wants, today (docs/plans/screening.md).
 * The shape on top (picked, drawn, or another stock's), what else they must meet under it, and
 * what is found right below, worked out again with every change.
 */
const emit = defineEmits<{ open: [id: InstrumentId] }>()

const { choice, conditions, market, strictness, period, industry, sort, view } = useScreenState()

// ── The shape ──────────────────────────────────────────────────────────────────────────────

const MODES = [
  { value: 'pattern', label: '現成型態' },
  { value: 'drawing', label: '自己畫' },
  { value: 'any', label: '不限型態' },
] as const
type Mode = (typeof MODES)[number]['value']
const edit = (change: Partial<Choice>) => (choice.value = { ...choice.value, ...change })

const mode = computed<Mode>({
  get: () => (choice.value.kind === 'like' ? 'drawing' : choice.value.kind),
  set: (next) => {
    if (next === mode.value) return
    const { pattern, points, like } = choice.value
    if (next !== 'drawing') return edit({ kind: next })
    if (like) return edit({ kind: 'like' })
    // The first time, the pattern one was looking at is there to be pulled into shape.
    const start = PATTERN_BY_ID.get(pattern)
    edit({
      kind: 'drawing',
      points: points.length > 0 || !start?.drawn ? points : start.icon[0]!,
      snapped: false,
    })
  },
})
const pattern = computed({
  get: () => choice.value.pattern,
  set: (id: string) => edit({ kind: 'pattern', pattern: id }),
})

/** The line while it is being drawn; not kept until it is let go. */
const live = shallowRef<Drawing | null>(null)
// The whole market is compared at every step: a few times a second is as good as following.
const follow = useThrottleFn((points: Drawing | null) => (live.value = points), 120, true)
const likeBars = shallowRef<Bars | null>(null)
const like = computed(() => (choice.value.kind === 'like' ? choice.value.like : null))
const likeLength = computed(() => (like.value ? spanNear(period.value, like.value.length) : 0))
const likeLine = computed(() => {
  if (!like.value) return null
  if (!likeBars.value) return like.value.points
  // Hardly any move over so long: no line, and then nothing is like it.
  return mainTurns(drawingOf(chartOf(likeBars.value), likeLength.value) ?? [])
})
const line = computed<Drawing>(() => live.value ?? likeLine.value ?? choice.value.points)
const drawn = computed<Shape>(() => ({ kind: 'drawing', points: line.value }))
const nearest = computed(() =>
  choice.value.kind === 'drawing' && !live.value ? recognise(line.value) : null,
)
const snapped = computed(() => choice.value.snapped && nearest.value !== null)
const shape = computed<Shape | null>(() => {
  const { kind } = choice.value
  if (kind === 'any') return null
  if (kind === 'pattern') return patternShape(choice.value.pattern)
  return snapped.value ? patternShape(nearest.value!.pattern.id) : drawn.value
})
/** What is looked for in effect, for the words: the pattern a drawing goes by is that pattern. */
const wanted = computed<Choice>(() =>
  snapped.value
    ? { ...choice.value, kind: 'pattern', pattern: nearest.value!.pattern.id }
    : choice.value,
)

/** Lines before the one on the pad, for 上一步. */
const history = shallowRef<Drawing[]>([])
function draw(points: Drawing) {
  history.value = [
    ...history.value,
    choice.value.kind === 'like' ? line.value : choice.value.points,
  ].slice(-50)
  live.value = null
  // In place of the step still held back, which would otherwise arrive after this.
  void follow(null)
  edit({ kind: 'drawing', points, like: null, snapped: false })
}
function undo() {
  const before = history.value.at(-1)
  if (!before) return
  history.value = history.value.slice(0, -1)
  edit({ kind: 'drawing', points: before, like: null, snapped: false })
}
const STARTS = PATTERNS.filter((one) => one.drawn)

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
const spans = computed(() =>
  SPANS[period.value].map(({ length, label }) => ({ value: String(length), label })),
)
const span = computed({
  get: () => String(likeLength.value),
  set: (length: string) =>
    like.value && edit({ like: { ...like.value, length: Number(length), points: line.value } }),
})

// ── What else they must meet ───────────────────────────────────────────────────────────────

const MARKET_OPTIONS: readonly { value: RankingMarket; label: string }[] = [
  { value: 'tse', label: '上市' },
  { value: 'otc', label: '上櫃' },
  { value: 'all', label: '全部' },
]
const names = computed(() => conditions.value.map((one) => conditionText(one).name))
const picking = ref(false)
function toggle(entry: ScreenCondition) {
  const others = conditions.value.filter((one) => !isSame(one, entry))
  conditions.value = others.length < conditions.value.length ? others : [...conditions.value, entry]
}
/** One changed into another that is there already takes its place. */
const change = (index: number, condition: ScreenCondition) =>
  (conditions.value = conditions.value
    .with(index, condition)
    .filter((one, i) => i === index || !isSame(one, condition)))
// What was pressed goes away with its row: the keyboard carries on from 加條件.
const root = useTemplateRef<HTMLElement>('root')
const carryOn = () =>
  nextTick(() =>
    root.value?.querySelector<HTMLElement>('[data-add]')?.focus({ preventScroll: true }),
  )
function remove(index: number) {
  const removed = conditions.value[index]
  if (!removed) return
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

const judged = computed(() => conditions.value.map(asCondition))
const screen = useScreen(() => ({
  market: market.value,
  period: period.value,
  shape: shape.value,
  strictness: strictness.value,
  conditions: judged.value,
  industry: industry.value,
  except: like.value?.id ?? null,
}))
const { result, patternCounts, fetching, filling, complete, days, daysNeeded, failed, retry } =
  screen
watch(
  () => (like.value ? screen.barsOf(like.value.id) : null),
  (bars) => (likeBars.value = bars),
  { immediate: true },
)

// Our own download reports within seconds; still nothing after that is another page's turn.
const silent = computed(
  () => fetching.value === null && filling.value.every(({ progress }) => progress === null),
)
const silentFor = refDebounced(silent, 4000)
const has = computed(() => result.value.date !== null)
/** All closes are in, and only ex-dividends still to come: the tables can take minutes. */
const adjusting = computed(
  () =>
    has.value &&
    filling.value.length > 0 &&
    filling.value.every(({ progress }) => progress !== null && progress.saved >= progress.count),
)
const enough = computed(() => has.value && (days.value >= daysNeeded.value || adjusting.value))
const unadjusted = computed(
  () => screen.unadjusted.value || (adjusting.value && days.value < daysNeeded.value),
)
const online = useOnline()
const loading = computed(() => {
  if (!online.value) return null
  return loadingOf({
    fetching: fetching.value,
    period: period.value,
    seeding: seedProgress.value !== null,
    filling: filling.value,
    need: daysNeeded.value,
    shown: has.value,
    enough: enough.value,
    waiting: silent.value && silentFor.value && failed.value.length === 0,
  })
})
/** Nothing more is coming that could change the count. */
const settled = computed(
  () =>
    has.value &&
    !screen.awaitingIndustries.value &&
    (complete.value ||
      (enough.value &&
        !loading.value?.long &&
        // All stocks may be in, but only the most traded listed until they are saved.
        fetching.value === null &&
        // The hourly bars are there once patterns are counted in them.
        (period.value !== '60m' || patternCounts.value !== null))),
)
const failures = computed(() =>
  failed.value.map(({ venue, error }) => ({
    venue,
    text: `${MARKETS[venue].label}的收盤沒有更新（${describeFailure(error)}）`,
  })),
)
const halted = computed(() =>
  has.value &&
  !settled.value &&
  !offer.value &&
  !screen.hoursError.value &&
  (!online.value || (!loading.value && failures.value.length > 0))
    ? haltedText(
        { days: days.value, need: daysNeeded.value, online: online.value },
        failed.value.map(({ error }) => describeFailure(error)),
      )
    : null,
)

/** Minutes of asking the exchanges a day at a time: only once agreed to. */
const offer = computed(() => {
  const seconds = screen.exchangeSeconds.value
  return online.value && seconds !== null
    ? `Yahoo 連不上，可以改從交易所下載，${formatRemaining(seconds)}`
    : null
})

function goOn() {
  screen.fetchFromExchange()
  void carryOn()
}

const day = computed(() => (result.value.date ? shortDate(result.value.date) : null))
/** None is alike enough, and those that come nearest are listed; not before that is certain. */
const closest = computed(() => settled.value && result.value.closest)
const found = computed(() => (result.value.closest ? 0 : result.value.rows.length))
const listed = computed(() => (closest.value ? result.value.rows.length : found.value))
const empty = computed(() => settled.value && !blank.value && !still.value && found.value === 0)
/** Hourly bars run on into today, past the day whose closes are listed. */
const hourDay = computed(() => {
  const last = period.value === '60m' ? result.value.rows[0]?.bars?.date.at(-1) : undefined
  return last ? shortDate(last) : null
})
const { nameOf, directory } = useKnownNames(() => has.value)
const naming = computed(() => directory.isPlaceholderData.value && directory.isFetching.value)
const labelOf = (id: InstrumentId) => nameOf(id) ?? id.slice(id.indexOf(':') + 1)
const likeName = computed(() => (like.value ? labelOf(like.value.id) : ''))
const blank = computed(() => choice.value.kind === 'drawing' && line.value.length === 0)
const still = computed(() => like.value !== null && line.value.length === 0)
const finding = computed(() => findingText(wanted.value, likeName.value, conditions.value.length))
const nothing = computed(() =>
  closest.value
    ? closestTitle(listed.value)
    : emptyTitle(finding.value, shape.value !== null && (names.value.length > 0 || industry.value)),
)
const alone = computed(() =>
  conditions.value.map((_, i) => {
    const own = result.value.alone[i] ?? 0
    return settled.value || own > 0 ? own : null
  }),
)

const industryOptions = computed(() => {
  const all = result.value.industries
  const own = industry.value
  const missing = own !== null && !all.some(({ name }) => name === own)
  return [
    { options: [{ value: ALL, label: '全部產業' }] },
    {
      options: [...all, ...(missing ? [{ name: own, count: 0 }] : [])].map(({ name, count }) => ({
        value: name,
        label: `${name} ${count}`,
      })),
    },
  ]
})
const ALL = '*'
const industryPicked = computed({
  get: () => industry.value ?? ALL,
  set: (next: string) => (industry.value = next === ALL ? null : next),
})
const sortOptions = computed(() => [
  {
    options: SORTS.filter((one) => one !== 'alike' || shape.value).map((value) => ({
      value,
      label: sortLabel(value, wanted.value),
    })),
  },
])
const sorting = computed({
  get: () => (sort.value === 'alike' && !shape.value ? 'turnover' : sort.value),
  set: (next) => (sort.value = next),
})
const sorted = computed(() => sortRows(result.value.rows, sorting.value))

// The same object for the same stock: the list can then leave alone the rows it has (`v-memo`).
const made = computed(() => {
  void [market.value, period.value, directory.data.value]
  return new WeakMap<ScreenRow, ChartRow>()
})
function rowOf(row: ScreenRow): ChartRow {
  const known = made.value.get(row) ?? makeRow(row)
  made.value.set(row, known)
  return known
}
function makeRow({ id, close, change: ratio, turnover, bars, match }: ScreenRow): ChartRow {
  const long = bars && match ? lengthText(bars.close.length, match, period.value) : ''
  const likeness = matchText(match)
  return {
    id,
    name: labelOf(id),
    price: close,
    changeRatio: ratio,
    turnover: turnover < 1e7 ? '不到 0.1 億' : `${formatYi(turnover)} 億`,
    bars,
    match,
    likeness,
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
    conditions.value,
    industry.value,
    sorting.value,
  ]),
)
const before = recallPlace(key.value)
const grown = shallowRef({ key: key.value, count: before?.count ?? LIST_STEP })
// While a line is pulled every step lists others: only as many as come first.
const count = computed(() =>
  grown.value.key === key.value && !live.value ? grown.value.count : LIST_STEP,
)
const rows = computed(() => sorted.value.slice(0, count.value).map(rowOf))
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

// Going through what was found means opening one and coming back: to the same place.
function open(id: InstrumentId) {
  rememberPlace(key.value, {
    count: count.value,
    flipped: view.value === 'chart' ? id : null,
    scroll: scroller()?.scrollTop ?? 0,
  })
  emit('open', id)
}
if (before) {
  const stop = watch(
    () => rows.value.length > 0 && !naming.value,
    async (there) => {
      if (!there) return
      await nextTick()
      stop()
      scroller()?.scrollTo({ top: before.scroll })
    },
    { immediate: true, flush: 'post' },
  )
}

const leaveLike = () => like.value && edit({ kind: like.value.from, like: null })
function findAlike(id: InstrumentId) {
  const row = result.value.rows.find((one) => one.id === id)
  if (!row?.bars) return
  const length = spanNear(
    period.value,
    row.match ? row.bars.close.length - row.match.from : period.value === 'w' ? 26 : 60,
  )
  const { kind } = choice.value
  const from = kind === 'like' ? (like.value?.from ?? 'pattern') : kind
  const points = mainTurns(drawingOf(chartOf(row.bars), length) ?? [])
  edit({ kind: 'like', like: { id, length, points, from } })
  scroller()?.scrollTo({ top: 0 })
}

const watchlist = useWatchlist()
const group = computed(() => watchlist.activeGroup.value)
function addAll() {
  if (!group.value) return
  const ids = sorted.value.map(({ id }) => id)
  const present = new Set(group.value.items)
  if (ids.every((id) => present.has(id))) toast(`「${group.value.name}」已經有這 ${ids.length} 檔`)
  else addItems(group.value.id, ids)
}

const allWays = computed(() =>
  waysOut(result.value, names.value, wanted.value, {
    industry: industry.value,
    strict: strictness.value !== 'loose',
    patternCounts: patternCounts.value,
  }),
)
/** What comes nearest is as loose as it gets. */
const ways = computed(() =>
  closest.value ? allWays.value.filter(({ kind }) => kind !== 'loosen') : allWays.value,
)
function take(way: WayOut) {
  if (way.kind === 'condition') return remove(way.index)
  void carryOn()
  if (way.kind === 'industry') industry.value = null
  else if (way.kind === 'loosen') strictness.value = 'loose'
  else pattern.value = way.id
}

/** For screen readers: the outcome, not every stock that comes in. */
const announcement = computed(() => {
  if (loading.value?.long) return '正在載入收盤資料'
  if (!settled.value || live.value) return ''
  return empty.value ? nothing.value : `${found.value} 檔${finding.value}`
})

const COMPACT =
  'h-6 gap-0.5 bg-transparent pr-0.5 pl-1.5 text-xs text-muted-foreground hover:text-foreground'
</script>

<template>
  <section ref="root" aria-label="選股" class="@container">
    <p class="sr-only" aria-live="polite">{{ announcement }}</p>

    <div class="flex min-h-9 flex-wrap items-center justify-between gap-x-1 px-3 py-1.5">
      <SegmentedControl
        v-model="mode"
        :options="MODES"
        label="要找的走勢"
        tight
        class="flex-nowrap"
      />
      <SegmentedControl
        v-model="period"
        :options="PERIODS"
        label="看哪種 K 線"
        tight
        class="flex-nowrap"
      />
    </div>

    <PatternPicker
      v-if="mode === 'pattern'"
      v-model="pattern"
      :counts="has ? patternCounts : null"
      :counting="online && !offer && !screen.hoursError.value"
      :day="day"
    />
    <template v-else-if="mode === 'drawing'">
      <DrawPad
        :points="like ? line : choice.points"
        :ghost="snapped ? nearest!.pattern.icon[0] : null"
        :bars="likeBars"
        :from="likeBars ? Math.max(0, likeBars.close.length - likeLength) : 0"
        @live="follow"
        @commit="draw"
      />
      <div class="flex h-8 items-center gap-1 pr-1.5 pl-3">
        <template v-if="like">
          <Tooltip :text="likeName">
            <span class="min-w-0 truncate text-xs font-medium">{{ likeName }}</span>
          </Tooltip>
          <Tooltip v-if="likeStays" :text="likeStays">
            <span class="shrink-0 text-xs text-muted-foreground">沿用原本的線</span>
          </Tooltip>
          <span v-if="likeBars" class="shrink-0 text-xs text-muted-foreground">最近</span>
          <SegmentedControl
            v-if="likeBars"
            v-model="span"
            :options="spans"
            label="看最近多久"
            tight
            class="shrink-0"
          />
        </template>
        <template v-else>
          <div v-if="nearest" class="flex gap-0.5" role="group" aria-label="比對方式">
            <button
              v-for="own in [true, false]"
              :key="String(own)"
              type="button"
              :aria-pressed="own !== snapped"
              class="h-6 rounded-md px-1.5 text-xs whitespace-nowrap text-muted-foreground transition-colors hover:bg-accent hover:text-foreground aria-pressed:bg-accent aria-pressed:font-medium aria-pressed:text-foreground"
              @click="edit({ snapped: !own })"
            >
              {{ own ? '照我畫的' : `照${spaced(nearest.pattern.name)}` }}
            </button>
          </div>
          <span v-else class="min-w-0 truncate text-2xs text-subtle-foreground">
            拖圓點修改，或重畫一條
          </span>
        </template>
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
          <DropdownMenuRoot>
            <DropdownMenuTrigger
              class="flex h-6 items-center gap-0.5 rounded-md pr-0.5 pl-1.5 text-xs whitespace-nowrap text-muted-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent"
            >
              套型態<ChevronDown class="size-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuContent
                align="end"
                :side-offset="4"
                :collision-padding="8"
                class="scroll-y z-20 max-h-(--reka-dropdown-menu-content-available-height) rounded-lg border bg-surface-raised p-1 text-sm shadow-lg"
              >
                <DropdownMenuItem
                  v-for="start in STARTS"
                  :key="start.id"
                  class="flex h-7 cursor-pointer items-center gap-2 rounded-md px-2 outline-none data-highlighted:bg-accent-raised"
                  @select="draw(start.icon[0]!)"
                >
                  <PatternIcon :lines="start.icon" class="text-muted-foreground" />
                  {{ start.name }}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
          <Tooltip text="上一步">
            <Button
              variant="ghost"
              size="icon"
              aria-label="上一步"
              :disabled="history.length === 0"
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
              :disabled="line.length === 0"
              @click="draw([])"
            >
              <X class="size-3.5" />
            </Button>
          </Tooltip>
        </template>
      </div>
    </template>

    <div class="mt-1 border-t">
      <div class="flex h-8 items-center gap-1 px-3">
        <SegmentedControl v-model="market" :options="MARKET_OPTIONS" label="市場" tight />
        <span class="mx-0.5 h-4 w-px shrink-0 bg-border" aria-hidden="true" />
        <SelectField
          v-model="industryPicked"
          :groups="industryOptions"
          label="產業，數字是符合其他條件的檔數"
          :class="cn(COMPACT, 'max-w-36', industry && 'font-medium text-foreground')"
        />
        <span class="flex-1" />
        <Button
          variant="ghost"
          size="sm"
          data-add
          class="-mr-1.5 px-1.5"
          :aria-expanded="picking"
          @click="picking = !picking"
        >
          <Plus class="size-3.5" />條件
        </Button>
      </div>
      <button
        v-if="screen.industriesError.value && industry"
        type="button"
        :class="CHIPS_MORE"
        class="h-auto min-h-7 px-3 py-1"
        @click="retry"
      >
        產業資料沒有載入（{{ describeFailure(screen.industriesError.value) }}），先列全部產業 · 重試
      </button>
      <p
        v-else-if="screen.awaitingIndustries.value"
        class="px-3 pb-1.5 text-2xs text-subtle-foreground"
      >
        正在載入產業資料，先列全部產業
      </p>
      <ScreenConditions
        v-if="conditions.length > 0 && !picking"
        :conditions="conditions"
        :alone="alone"
        @change="change"
        @remove="remove"
      />
    </div>

    <template v-if="picking">
      <div
        class="sticky top-0 z-[1] flex h-9 items-center gap-2 border-y bg-background px-3 text-xs"
      >
        <span class="min-w-0 flex-1 truncate text-muted-foreground">
          已選 {{ conditions.length }} 個條件<template v-if="has && !blank">
            · {{ settled ? '' : '目前 '
            }}<span class="font-medium text-foreground"
              >{{ found.toLocaleString('en-US') }} 檔</span
            ></template
          >
        </span>
        <Button size="sm" @click="picking = false">看結果</Button>
      </div>
      <ScreenCatalogue :chosen="conditions" @toggle="toggle" />
      <p class="border-t px-3 py-2 text-2xs text-subtle-foreground">
        選了就會列在上面，天數和倍數都還能改。條件一律看日 K 的收盤。
      </p>
    </template>

    <template v-else>
      <div ref="results" class="border-t">
        <div class="flex items-start gap-0.5 pt-1.5 pr-1.5 pl-3">
          <p class="min-w-0 flex-1 pt-0.5 text-sm text-muted-foreground">
            <span v-if="empty" class="font-semibold text-foreground">{{ nothing }}</span>
            <template v-else-if="has && !blank && !still && (settled || found > 0)">
              <span class="font-semibold text-foreground"
                >{{ settled ? '' : '目前 ' }}{{ found.toLocaleString('en-US') }} 檔</span
              >{{ finding }}
            </template>
            <template v-else-if="blank">畫一條線，像它的股票會列在這裡</template>
            <template v-else>{{ finding }}的股票</template>
          </p>
          <HelpTip v-if="shape" :help="SCREEN_HELP" />
          <template v-if="found > 0">
            <Tooltip :text="`把這 ${found} 檔全部加入「${group?.name ?? ''}」`">
              <Button variant="ghost" size="sm" class="px-1.5" @click="addAll">
                <Plus class="size-3.5" />全部加入
              </Button>
            </Tooltip>
            <CurrentGroupPicker label-class="hidden" />
          </template>
        </div>
        <p class="px-3 pb-1.5 text-2xs text-subtle-foreground">
          <template v-if="shape && period === '60m'">
            走勢看 60 分 K{{ hourDay ? `（到 ${hourDay}）` : '' }}，股價和條件看 {{ day }} 收盤
          </template>
          <template v-else-if="day">{{ day }} 收盤</template>
          <template v-if="shape && period === 'w'"> · 走勢看週 K，條件看日 K</template>
          <Tooltip
            v-if="settled && result.unknown > 0"
            text="上市不久，或當天沒有成交，看不出符不符合條件，所以沒有列入"
          >
            <span class="whitespace-nowrap">
              · 另有 {{ result.unknown.toLocaleString('en-US') }} 檔資料不足</span
            >
          </Tooltip>
        </p>
      </div>

      <div v-if="offer" class="border-t px-3 py-3">
        <p class="text-xs font-medium">{{ offer }}</p>
        <p class="mt-0.5 text-2xs text-muted-foreground">
          交易所一次只給一天的資料，所以要等。離開這一頁會暫停，回來再接著下載。
        </p>
        <div class="mt-2 flex gap-1">
          <Button size="sm" @click="goOn">從交易所下載</Button>
          <Button variant="ghost" size="sm" @click="retry">再試一次</Button>
        </div>
      </div>
      <div v-else-if="loading" class="border-t px-3 py-2">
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
        class="w-full border-t px-3 py-2.5 text-left text-xs font-medium"
        :class="online && 'transition-colors hover:bg-accent'"
        @click="online && retry()"
      >
        {{ halted }}{{ online ? ' · 重試' : '' }}
      </component>
      <button
        v-for="failure in settled && !offer ? failures : []"
        :key="failure.venue"
        type="button"
        :class="CHIPS_MORE"
        class="h-auto min-h-7 border-t px-3 py-1"
        @click="retry"
      >
        {{ failure.text }} · 重試
      </button>
      <p v-if="has && unadjusted" class="flex items-center gap-1 px-3 pb-1.5 text-2xs">
        <TriangleAlert class="size-3 shrink-0 text-warning" aria-hidden="true" />
        {{ unadjustedText(filling.length > 0) }}
      </p>
      <p v-if="settled && screen.behind.value && !online" class="px-3 pb-1.5 text-2xs">
        目前沒有網路，先用 {{ day }} 的收盤
      </p>
      <p
        v-if="settled && screen.awaiting.value"
        class="flex items-center gap-1 px-3 pb-1.5 text-2xs"
      >
        <TriangleAlert class="size-3 shrink-0 text-warning" aria-hidden="true" />
        {{ shortDate(screen.awaiting.value) }} 的收盤還沒公布，先用 {{ day }} 的
      </p>

      <ErrorState
        v-if="screen.hoursError.value"
        title="無法取得 60 分 K"
        :detail="describeFailure(screen.hoursError.value)"
        @retry="retry"
      />
      <template v-else-if="listed > 0 && !naming">
        <ul v-if="closest && ways.length > 0" class="divide-y border-t" aria-label="可以怎麼改">
          <li v-for="way in ways" :key="way.text">
            <button
              type="button"
              class="flex h-9 w-full items-center justify-between gap-2 px-3 text-left text-xs font-medium transition-colors hover:bg-accent focus-visible:outline-offset-[-2px]"
              @click="take(way)"
            >
              {{ way.text }}
              <ChevronRight class="size-3.5 shrink-0 text-subtle-foreground" />
            </button>
          </li>
        </ul>
        <div class="sticky top-0 z-[1] flex h-8 items-center gap-0.5 border-y bg-background px-1.5">
          <SelectField
            v-if="shape"
            v-model="strictness"
            :groups="[{ options: STRICTNESS }]"
            label="比對的嚴格程度"
            :class="COMPACT"
          />
          <SelectField v-model="sorting" :groups="sortOptions" label="排序" :class="COMPACT" />
          <span class="flex-1" />
          <Tooltip v-for="option in VIEW_BUTTONS" :key="option.value" :text="option.label">
            <Button
              variant="ghost"
              size="icon"
              :aria-label="option.label"
              :aria-pressed="view === option.value"
              class="aria-pressed:bg-accent aria-pressed:text-foreground"
              @click="show(option.value)"
            >
              <component :is="option.icon" class="size-3.5" />
            </Button>
          </Tooltip>
        </div>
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
      <p v-else-if="blank" class="border-t px-3 py-6 text-center text-xs text-muted-foreground">
        也可以從「套型態」選一個來改
      </p>
      <p v-else-if="still" class="border-t px-3 py-6 text-center text-xs text-muted-foreground">
        {{ likeName }}這段時間幾乎沒有起伏，比不出形狀，換長一點的時間看看
      </p>
      <ul v-else-if="empty" class="divide-y border-t" aria-label="可以怎麼改">
        <li v-for="way in ways" :key="way.text">
          <button
            type="button"
            class="flex h-9 w-full items-center justify-between gap-2 px-3 text-left text-xs font-medium transition-colors hover:bg-accent focus-visible:outline-offset-[-2px]"
            @click="take(way)"
          >
            {{ way.text }}
            <ChevronRight class="size-3.5 shrink-0 text-subtle-foreground" />
          </button>
        </li>
      </ul>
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
      <ul v-else-if="!halted && !offer" class="divide-y border-t" role="status" aria-label="載入中">
        <li v-for="n in 5" :key="n" class="flex h-16 items-center gap-2 px-3" aria-hidden="true">
          <div class="flex-1 space-y-1.5">
            <Skeleton class="h-3.5 w-16" />
            <Skeleton class="h-2.5 w-10" />
          </div>
          <Skeleton class="h-11 w-29 @[23rem]:w-36" />
          <div class="w-16 space-y-1.5">
            <Skeleton class="ml-auto h-3.5 w-12" />
            <Skeleton class="ml-auto h-2.5 w-10" />
          </div>
        </li>
      </ul>
    </template>
  </section>
</template>
