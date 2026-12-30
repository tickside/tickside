import { refDebounced, useOnline, useThrottleFn } from '@vueuse/core'
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'

import type { Bars } from '@tickside/core/compute/patterns/bars'
import type { Drawing } from '@tickside/core/compute/patterns/outline'
import {
  chartOf,
  drawingOf,
  PATTERN_BY_ID,
  recognise,
} from '@tickside/core/compute/patterns/patterns'
import type { Shape } from '@tickside/core/compute/patterns/search'
import { stockDatasetsOf } from '@tickside/core/compute/screening/needs'
import type { Condition } from '@tickside/core/compute/stock-features/condition'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { MARKETS } from '@tickside/core/domain/market'
import { formatRemaining } from '@/features/instrument-detail/chips/chips-format'
import { describeFailure } from '@/queries/errors'
import { useKnownNames } from '@/queries/known-names'
import { seedProgress } from '@/queries/market-seed'
import { useScreen } from '@/queries/screen'

import { mainTurns } from './drawing'
import {
  fitStage,
  looksForSame,
  patternShape,
  spanNear,
  SPANS,
  stagesOf,
  type Choice,
} from './screen-choice'
import { asCondition, type ScreenCondition } from './screen-conditions'
import {
  companyFailedText,
  failedText,
  handsText,
  loadingOf,
  rowsOffer,
  sheetText,
} from './screen-view'
import { useScreenState } from './use-screen-state'

/** The same array while it asks the same: a number of a bonus is not to judge the musts again. */
const asked = (of: () => readonly ScreenCondition[]) =>
  computed<readonly Condition[]>((before) => {
    const own = of().map(asCondition)
    return JSON.stringify(own) === JSON.stringify(before) ? before! : own
  })

/**
 * How the pad was left, for as long as this page lives: 選股 is gone while its conditions or a
 * stock are open, and 上一步 is to go on from there.
 */
let pad: { choice: Choice; history: readonly Choice[]; drawing: boolean } | null = null
export const forgetPad = () => (pad = null)

/**
 * What 選股 looks for and what it finds, shared by its page and by that of its conditions: both
 * change the same question and show the same count.
 */
/** `looking`: conditions shown with their counts, picked or not. */
export function useScreening(looking: () => readonly ScreenCondition[] = () => []) {
  const state = useScreenState()
  const { choice, conditions, market, strictness, period, industries } = state
  const left = pad && looksForSame(pad.choice, choice.value) ? pad : null

  const edit = (change: Partial<Choice>) => (choice.value = { ...choice.value, ...change })
  function choose(id: string) {
    keep()
    if (id === 'any' || id === 'drawing') edit({ kind: id, snapped: false })
    else edit({ kind: 'pattern', pattern: id })
    closeEmptyPad()
  }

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
  /** On the pad: a pattern that is drawn is there to be pulled into shape; the others are not. */
  const padded = computed<Drawing>(() => {
    const { kind, pattern, points } = choice.value
    // Not the step being pulled: the pad tells a change by what it was given.
    if (kind === 'like') return likeLine.value ?? []
    if (kind === 'drawing') return points
    const start = kind === 'pattern' ? PATTERN_BY_ID.get(pattern) : undefined
    return start?.drawn ? start.icon[0]! : []
  })
  const drawing = ref(
    left?.drawing ?? (choice.value.kind === 'drawing' || choice.value.kind === 'like'),
  )
  /** Something else is looked for, and there is nothing of it on the pad to pull at. */
  function closeEmptyPad() {
    if (padded.value.length === 0) drawing.value = false
  }
  const drawn = computed<Shape>(() => ({ kind: 'drawing', points: line.value }))
  const nearest = computed(() =>
    choice.value.kind === 'drawing' && !live.value ? recognise(line.value) : null,
  )
  const snapped = computed(() => choice.value.snapped && nearest.value !== null)
  const by = computed({
    get: () => (snapped.value ? 'pattern' : 'own'),
    set: (next: 'own' | 'pattern') => edit({ snapped: next === 'pattern' }),
  })
  const shape = computed<Shape | null>(() => {
    const { kind } = choice.value
    if (live.value) return drawn.value
    if (kind === 'any') return null
    if (kind === 'pattern') return patternShape(choice.value.pattern)
    return snapped.value ? patternShape(nearest.value!.pattern.id) : drawn.value
  })
  /** What is looked for in effect, for the words: the pattern a drawing goes by is that pattern. */
  const wanted = computed<Choice>(() => {
    if (live.value) return { ...choice.value, kind: 'drawing' }
    return snapped.value
      ? { ...choice.value, kind: 'pattern', pattern: nearest.value!.pattern.id }
      : choice.value
  })

  /** What was looked for before each change of it, for 上一步. */
  const history = shallowRef<readonly Choice[]>(left?.history ?? [])
  function keep() {
    history.value = [...history.value, choice.value].slice(-50)
  }
  /** Without those that would change nothing: the same picked again, 像這檔的 come back from. */
  const earlier = computed(() => {
    const at = history.value.findLastIndex((one) => !looksForSame(one, choice.value))
    return history.value.slice(0, at + 1)
  })
  const canUndo = computed(() => earlier.value.length > 0)
  function undo() {
    const before = earlier.value.at(-1)
    if (!before) return
    history.value = earlier.value.slice(0, -1)
    choice.value = before
  }
  function draw(points: Drawing) {
    keep()
    live.value = null
    // In place of the step still held back, which would otherwise arrive after this.
    void follow(null)
    edit({ kind: 'drawing', points, like: null, snapped: false })
  }
  /** Any shape again, with the pad left open for another line. */
  function clear() {
    draw([])
    edit({ kind: 'any' })
  }
  /** 像這檔的: its last `length` bars, looked for in the others. */
  function lookLike(id: InstrumentId, bars: Bars, length: number) {
    const { kind } = choice.value
    const from = kind === 'like' ? (like.value?.from ?? 'pattern') : kind
    const points = mainTurns(drawingOf(chartOf(bars), length) ?? [])
    keep()
    edit({ kind: 'like', like: { id, length, points, from } })
    drawing.value = true
  }
  function leaveLike() {
    if (!like.value) return
    edit({ kind: like.value.from, like: null })
    closeEmptyPad()
  }
  onScopeDispose(() => {
    pad = { choice: choice.value, history: history.value, drawing: drawing.value }
  })

  const spans = computed(() =>
    SPANS[period.value].map(({ length, label }) => ({ value: String(length), label })),
  )
  const span = computed({
    get: () => String(likeLength.value),
    set: (length: string) =>
      like.value && edit({ like: { ...like.value, length: Number(length), points: line.value } }),
  })

  /** Those a stock must meet, and those that only put it first. */
  const required = computed(() => conditions.value.filter(({ bonus }) => !bonus))
  const bonuses = computed(() => conditions.value.filter(({ bonus }) => bonus))
  const judged = asked(() => required.value)
  const judgedBonuses = asked(() => bonuses.value)
  const looked = asked(looking)
  /** To choose from; none where what is looked for has none. */
  const stages = computed(() => stagesOf(shape.value))
  const stage = computed({
    get: () => fitStage(state.stage.value, stages.value),
    set: (next) => (state.stage.value = next),
  })
  const screen = useScreen(() => ({
    market: market.value,
    period: period.value,
    shape: shape.value,
    strictness: strictness.value,
    stage: stage.value === 'all' ? null : stage.value,
    conditions: judged.value,
    bonuses: judgedBonuses.value,
    looking: looked.value,
    industries: industries.value,
    except: like.value?.id ?? null,
  }))
  const { result, patternCounts, fetching, filling, complete, days, daysNeeded, failed } = screen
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
  const has = computed(() => result.value.date !== null && !screen.awaitingData.value)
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
      companies: [...screen.companiesLoading.value],
      sheets: screen.sheets.progress.value,
      rows: screen.rows.progress.value,
      holderTable: screen.holderTable.loading.value,
    })
  })
  /** Minutes of asking the exchanges a day at a time: only once agreed to. */
  const offer = computed(() => {
    const seconds = screen.exchangeSeconds.value
    if (!online.value || seconds === null) return null
    const [only, more] = screen.offered.value
    const one = only && !more && market.value === 'all'
    const without = one ? `Yahoo 沒有${MARKETS[only].label}的收盤` : 'Yahoo 連不上'
    return {
      text: `${without}，可以改從交易所下載，${formatRemaining(seconds)}`,
      retrying: failed.value.some(({ retrying }) => retrying),
    }
  })
  /** Reports of more days than are fetched unasked. */
  const sheetOffer = computed(() => {
    const { offered, seconds } = screen.sheets
    if (!online.value || offered.value.size === 0) return null
    const what = sheetText(offered.value)
    return { text: `要多下載幾十天的${what}才比得出來，${formatRemaining(seconds.value)}` }
  })
  /** More stocks than are asked about unasked, one at a time. */
  const stockOffer = computed(() => {
    const { offered, offeredStocks, seconds } = screen.rows
    return online.value && offered.value.size > 0
      ? rowsOffer(offered.value, offeredStocks.value, seconds.value)
      : null
  })
  const failures = computed(() => [
    ...failed.value
      // The offer tells of those.
      .filter(({ venue }) => !offer.value || !screen.offered.value.includes(venue))
      .map(({ venue, error, none, hourly, retrying }) => ({
        key: venue as string,
        text: `${failedText(MARKETS[venue].label, { none, hourly })}（${describeFailure(error)}）`,
        retrying,
      })),
    ...(screen.companiesFailed.value.size > 0
      ? [
          {
            key: 'companies',
            retrying: false,
            text: companyFailedText([...screen.companiesFailed.value]),
          },
        ]
      : []),
    ...(screen.sheets.failed.value.size > 0
      ? [
          {
            key: 'sheets',
            retrying: false,
            text: `${sheetText(screen.sheets.failed.value)}沒有載入（${describeFailure(screen.sheets.error.value)}），要用到的條件看不出符不符合`,
          },
        ]
      : []),
    ...(screen.holderTable.failed.value
      ? [
          {
            key: 'holder-table',
            retrying: false,
            text: `大戶持股沒有載入（${describeFailure(screen.holderTable.error.value)}），要用到的條件看不出符不符合`,
          },
        ]
      : []),
    ...(screen.rows.missing.value > 0 && screen.rows.loading.value.size === 0
      ? [
          {
            key: 'rows',
            retrying: false,
            text: `有 ${screen.rows.missing.value} 檔沒有查到（${describeFailure(screen.rows.error.value)}）${
              screen.rows.failed.value.size > 0
                ? `，${handsText(screen.rows.failed.value)}先停在這裡`
                : ''
            }`,
          },
        ]
      : []),
  ])
  /** Nothing more is coming that could change the count. */
  const settled = computed(
    () =>
      has.value &&
      !screen.awaitingIndustries.value &&
      screen.rows.loading.value.size === 0 &&
      // Of a must nothing is known until all are asked about; a bonus keeps none out.
      !judged.value.some((one) =>
        stockDatasetsOf(one).some((dataset) => screen.rows.offered.value.has(dataset)),
      ) &&
      (complete.value ||
        (enough.value &&
          !loading.value?.long &&
          // All stocks may be in, but only the most traded listed until they are saved.
          fetching.value === null &&
          // The hourly bars are there once patterns are counted in them.
          (period.value !== '60m' || patternCounts.value !== null))),
  )
  /** Without the day of 主力 they are judged on, though all have been asked about. */
  const late = computed(() =>
    settled.value && judged.value.some((one) => stockDatasetsOf(one).includes('brokers'))
      ? screen.rows.late.value
      : 0,
  )
  /** None is alike enough, and those that come nearest are listed; not before that is certain. */
  const closest = computed(() => settled.value && result.value.closest)
  const found = computed(() => (result.value.closest ? 0 : result.value.rows.length))
  const listed = computed(() => (closest.value ? result.value.rows.length : found.value))
  const empty = computed(() => settled.value && !still.value && found.value === 0)
  const { nameOf, directory } = useKnownNames(() => has.value)
  const naming = computed(() => directory.isPlaceholderData.value && directory.isFetching.value)
  const labelOf = (id: InstrumentId) => nameOf(id) ?? id.slice(id.indexOf(':') + 1)
  const likeName = computed(() => (like.value ? labelOf(like.value.id) : ''))
  const still = computed(() => like.value !== null && line.value.length === 0)
  return {
    ...state,
    required,
    bonuses,
    screen,
    // The shape
    edit,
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
    leaveLike,
    spans,
    span,
    shape,
    stages,
    stage,
    wanted,
    // What is found
    has,
    enough,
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
  }
}
