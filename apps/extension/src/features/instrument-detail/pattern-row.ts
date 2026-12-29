import type { CandlePeriod } from '@tickside/core/domain/candle'
import { PERIODS } from '@/features/screen/screen-choice'

import type { ShownPattern } from './use-patterns'

/** Widths at 11 px, of the widest font there is (work mode's); the last one is cut if they miss. */
const WIDE = 11
const NARROW = 6.7
const widthOf = (text: string) =>
  Array.from(text).reduce((sum, char) => sum + (char > '\u2e7f' ? WIDE : NARROW), 0)
/** The mark of its line, and the dashes before its price. */
const MARK = 14
const DASHES = 24
const GAP = 12
/**
 * As wide as it ever is: what is said of the price changes with every quote, and the ones after it
 * must not come and go with that.
 */
const widthOfOne = ({ name, price }: ShownPattern) =>
  MARK + widthOf(name) + (price ? DASHES + widthOf(`還差 10.0% 突破 ${price}`) : 0)

function fitting(patterns: readonly ShownPattern[], room: number) {
  let left = room + GAP
  const beyond = patterns.findIndex((pattern) => (left -= widthOfOne(pattern) + GAP) < 0)
  return patterns.slice(0, beyond < 0 ? patterns.length : Math.max(1, beyond))
}

/** Those with room in one line, in order; `lead`, the one last drawn, is always among them. */
export function inRow(
  patterns: readonly ShownPattern[],
  room: number,
  lead?: string | null,
): readonly ShownPattern[] {
  const first = fitting(patterns, room)
  const own = patterns.find(({ id }) => id === lead)
  if (!own || first.includes(own)) return first
  return fitting([own, ...patterns.filter((one) => one !== own)], room)
}

/**
 * The pattern to draw: the one picked, or found by 選股, where these bars have it too; else the
 * first, unless lines were turned off here. One asked for by name is drawn even then.
 */
export function drawnPattern(
  patterns: readonly ShownPattern[] | null,
  picked: string | undefined,
  hidden: boolean,
): ShownPattern | null {
  const own = patterns?.find(({ id }) => id === picked)
  return own ?? (hidden ? null : (patterns?.[0] ?? null))
}

/** The bars of 選股 that these are, to look for others like it in. */
export const screenPeriodOf = (period: CandlePeriod) =>
  PERIODS.find(({ value }) => value === period)?.value ?? null

/** Why a straight line is not, which in 選股 it is. */
export const STEPS = '除權息或減資那天，線會跟著股價跳一階'

/** Ex-dividends or reductions not all there: such a day may then pass for a fall or a jump. */
export type ScaleState = 'all' | 'coming' | 'missing'
export const adjustmentsText = (state: ScaleState) =>
  state === 'all'
    ? null
    : state === 'coming'
      ? '除權息與減資資料還在下載，型態可能會變'
      : '除權息或減資資料沒下載到，型態可能不準'

const SCALE_GAPS: Readonly<Record<ScaleState, string>> = {
  all: '',
  coming: '除權息與減資資料還在下載，較早的價格可能會變\n',
  missing: '有些除權息或減資資料沒下載到，那幾天的跳空可能還在\n',
}
/** What 還原 does, by what the chart shows now. */
export const adjustingText = (adjusting: boolean, state: ScaleState) =>
  adjusting
    ? `${SCALE_GAPS[state]}現在是還原價：把除權息、減資、分割造成的跳空補平，所以較早的價格和當時的成交價不同。成交量沒有還原。\n點一下看當時的成交價`
    : '現在是當時的成交價：除權息、減資、分割那天會有跳空。\n點一下看還原價'
