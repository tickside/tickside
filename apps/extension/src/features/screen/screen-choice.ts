import type { Drawing } from '@tickside/core/compute/patterns/outline'
import { PATTERN_BY_ID, type PatternGroup } from '@tickside/core/compute/patterns/patterns'
import type { Shape } from '@tickside/core/compute/patterns/search'
import { hasStages, type StageKind } from '@tickside/core/compute/patterns/stage'
import type { Strictness } from '@tickside/core/compute/patterns/trend-lines'
import { isInstrumentId, type InstrumentId } from '@tickside/core/domain/instrument'
import type { RankingMarket } from '@tickside/core/domain/ranking'
import type { StoredCondition, StoredShape } from '@/platform/user-data/ui-state-storage'
import type { ScreenPeriod } from '@tickside/core/compute/screening/needs'
import type { ScreenRow } from '@tickside/core/compute/screening/result'

import { restorePoints } from './drawing'

/** What 選股 is asked for, read back from what this device keeps; unknown values fall back. */

/** Another security's own last bars, looked for in the others (像這檔的). */
export interface Like {
  id: InstrumentId
  /** Bars, of the period on screen. */
  length: number
  /** Its line as last seen, until its bars are in. */
  points: Drawing
  /** What was looked for before it, to go back to. */
  from: Exclude<Choice['kind'], 'like'>
}

export interface Choice {
  /** 現成型態、自己畫、像這檔的、不限型態. */
  kind: 'pattern' | 'drawing' | 'like' | 'any'
  /** The pattern last picked, kept while another kind is on. */
  pattern: string
  /** The line last drawn, kept likewise; empty when there is none. */
  points: Drawing
  /** Go by the pattern the drawn line comes nearest to, instead of the line. */
  snapped: boolean
  like: Like | null
}

/** Something to look at on the first visit: a shape everyone knows. */
export const DEFAULT_CHOICE: Choice = {
  kind: 'pattern',
  pattern: 'double-bottom',
  points: [],
  snapped: false,
  like: null,
}
/** Without it the first visit lists stocks hardly anyone trades; a press removes it. */
export const DEFAULT_CONDITIONS: readonly StoredCondition[] = [
  { feature: 'average-volume', slots: { lots: 500, days: 5 } },
]

const BEFORE = ['pattern', 'drawing', 'any'] as const
const KINDS = ['pattern', 'drawing', 'like', 'any'] as const
export const oneOf = <T extends string>(
  known: readonly T[],
  value: string | null | undefined,
  otherwise: T,
): T => known.find((one) => one === value) ?? otherwise

export function restoreChoice(stored: StoredShape | null): Choice {
  if (!stored) return DEFAULT_CHOICE
  const { like } = stored
  const own =
    like && isInstrumentId(like.id) && Number.isInteger(like.length) && like.length > 0
      ? {
          id: like.id,
          length: like.length,
          points: restorePoints(like.points),
          from: oneOf(BEFORE, like.from, 'pattern'),
        }
      : null
  const points = restorePoints(stored.points)
  const kind = oneOf(KINDS, stored.kind, 'pattern')
  const without = kind === 'like' && !own ? 'pattern' : kind
  return {
    // No line is no shape to look for.
    kind: without === 'drawing' && points.length === 0 ? 'any' : without,
    pattern: PATTERN_BY_ID.has(stored.pattern ?? '') ? stored.pattern! : DEFAULT_CHOICE.pattern,
    points,
    snapped: stored.snapped,
    like: own,
  }
}

/** Whether both ask for the same: what is kept of the other kinds does not count. */
export function looksForSame(a: Choice, b: Choice): boolean {
  if (a.kind !== b.kind) return false
  if (a.kind === 'any') return true
  if (a.kind === 'pattern') return a.pattern === b.pattern
  if (a.kind === 'like') return a.like?.id === b.like?.id && a.like?.length === b.like?.length
  return a.snapped === b.snapped && JSON.stringify(a.points) === JSON.stringify(b.points)
}

/** One object a pattern: the same shape must not look like a new one (`useScreen`). */
const PATTERN_SHAPES: ReadonlyMap<string, Shape> = new Map(
  [...PATTERN_BY_ID.keys()].map((id) => [id, { kind: 'pattern', id }]),
)
export const patternShape = (id: string): Shape => PATTERN_SHAPES.get(id)!

export const STRICTNESS: readonly { value: Strictness; label: string }[] = [
  { value: 'loose', label: '寬鬆' },
  { value: 'normal', label: '一般' },
  { value: 'strict', label: '嚴格' },
]
/** How far along a pattern is to be; `all` is stored as none. */
export type StageChoice = StageKind | 'all'
export const STAGES: readonly StageChoice[] = [
  'all',
  'forming',
  'near-up',
  'near-down',
  'past-up',
  'past-down',
]
/** Out of the box already, by what they are: there is nothing to choose between. */
const DONE: ReadonlySet<string> = new Set(['breakout', 'breakdown'])
/** The stages what is looked for can be at; none where they do not tell its stocks apart. */
export function stagesOf(shape: Shape | null): readonly StageChoice[] {
  const pattern = shape?.kind === 'pattern' ? PATTERN_BY_ID.get(shape.id) : undefined
  if (!pattern || !hasStages(pattern) || DONE.has(pattern.id)) return []
  const against = pattern.neck && (pattern.neck.way === 'up' ? 'down' : 'up')
  return STAGES.filter((stage) => !against || !stage.endsWith(`-${against}`))
}
/** `stage` as `stages` has it: close to its price is that also where it is left the other way. */
export function fitStage(stage: StageChoice, stages: readonly StageChoice[]): StageChoice {
  const kind = stage.split('-')[0]!
  return stages.find((own) => own === stage) ?? stages.find((own) => own.startsWith(kind)) ?? 'all'
}

export const STRICTNESSES = STRICTNESS.map(({ value }) => value)

export const MARKET_OPTIONS: readonly { value: RankingMarket; label: string }[] = [
  { value: 'tse', label: '上市' },
  { value: 'otc', label: '上櫃' },
  { value: 'all', label: '全部' },
]

/** As said by itself: 全部 of what goes without saying only beside the other two. */
export const marketText = (market: RankingMarket) =>
  market === 'all' ? '上市櫃' : MARKET_OPTIONS.find(({ value }) => value === market)!.label

export const PERIODS: readonly { value: ScreenPeriod; label: string }[] = [
  { value: '60m', label: '60 分' },
  { value: 'd', label: '日 K' },
  { value: 'w', label: '週 K' },
]

export const GROUPS: readonly { value: PatternGroup; label: string }[] = [
  { value: 'bottom', label: '底部' },
  { value: 'top', label: '頭部' },
  { value: 'path', label: '走勢' },
  { value: 'range', label: '區間' },
  { value: 'continuation', label: '通道' },
  { value: 'line', label: '趨勢線' },
]

/** How far back 像這檔的 can look, in bars of each period: the lengths patterns are found in. */
export const SPANS: Readonly<Record<ScreenPeriod, readonly { length: number; label: string }[]>> = {
  // Five bars a day.
  '60m': [
    { length: 20, label: '4 天' },
    { length: 40, label: '8 天' },
    { length: 60, label: '12 天' },
    { length: 120, label: '24 天' },
  ],
  d: [
    { length: 20, label: '1 個月' },
    { length: 40, label: '2 個月' },
    { length: 60, label: '3 個月' },
    { length: 120, label: '半年' },
  ],
  w: [
    { length: 13, label: '1 季' },
    { length: 26, label: '半年' },
    { length: 39, label: '9 個月' },
    { length: 52, label: '1 年' },
  ],
}
/** The span nearest to `length`, for one of another period or of a match in between. */
export const spanNear = (period: ScreenPeriod, length: number): number =>
  SPANS[period].reduce((best, { length: own }) =>
    Math.abs(own - length) < Math.abs(best.length - length) ? { length: own, label: '' } : best,
  ).length

export type Sort = 'alike' | 'rise' | 'fall' | 'turnover'
export const SORTS: readonly Sort[] = ['alike', 'rise', 'fall', 'turnover']
export const VIEWS = ['list', 'chart'] as const

/** `rows` come the most alike first, the more traded before the less. */
export function sortRows(rows: readonly ScreenRow[], sort: Sort): readonly ScreenRow[] {
  if (sort === 'alike') return rows
  if (sort === 'turnover') return rows.toSorted((a, b) => b.turnover - a.turnover)
  const sign = sort === 'rise' ? -1 : 1
  // One without a close to compare with goes last, whichever way.
  const of = ({ change }: ScreenRow) => (change === null ? Infinity : change * sign)
  return rows.toSorted((a, b) => (of(a) === of(b) ? 0 : of(a) - of(b)))
}
