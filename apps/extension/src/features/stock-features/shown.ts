import type { Wanted } from '@tickside/core/compute/stock-features/find'

/**
 * Which of core's features each surface shows, most telling first (ADR 0027). A feature added to
 * core shows up here by adding a line; its wording works without one (`text.ts`).
 */

/** The day's move against the market and the sector, or against its own past without those. */
const MOVES: readonly Wanted[] = [
  { feature: 'against-market-up' },
  { feature: 'against-market-down' },
  { feature: 'stronger-than-market' },
  { feature: 'weaker-than-market' },
  { feature: 'falling-less' },
  { feature: 'rising-less' },
]
export const OWN_MOVES: readonly Wanted[] = [{ feature: 'big-rise' }, { feature: 'big-fall' }]
const VOLUME: Wanted = { feature: 'volume-surge' }
const sides = (make: (side: 'up' | 'down') => Wanted): Wanted[] => [make('up'), make('down')]
const crosses = (slots: { days: number; held: number; within: number }) =>
  sides((side) => ({ feature: `ma-cross-${side}`, slots }))
const extremes = (days: number, quiet?: number) =>
  sides((side) => ({
    feature: side === 'up' ? 'new-high' : 'new-low',
    slots: { days },
    quiet,
    once: side,
  }))
const flows = (kind: 'run' | 'turn' | 'record') =>
  ['foreign', 'trust'].flatMap((group) =>
    ['buy', 'sell'].map((trade): Wanted => ({ feature: `${group}-${trade}-${kind}` })),
  )
const MARGIN = ['margin-surge', 'margin-drop']

/** News only: what happened on the latest day, in the watchlist's 今日焦點. */
export const FOCUS: readonly Wanted[] = [
  ...MOVES,
  ...extremes(250, 20),
  ...extremes(60, 20),
  ...crosses({ days: 60, held: 20, within: 1 }),
  ...OWN_MOVES,
  VOLUME,
  ...crosses({ days: 20, held: 10, within: 1 }),
  ...flows('turn'),
  ...flows('record'),
  // The day the change becomes the largest, not each day it grows further.
  ...MARGIN.map((feature): Wanted => ({ feature, quiet: 1 })),
]

/** How the stock stands, as tags under its header: the news, and states that last a while. */
export const TAGS: readonly Wanted[] = [
  ...MOVES,
  ...OWN_MOVES,
  ...extremes(250),
  ...extremes(60),
  ...crosses({ days: 60, held: 20, within: 3 }),
  ...crosses({ days: 20, held: 10, within: 3 }),
  VOLUME,
  ...flows('record'),
  ...flows('turn'),
  ...flows('run'),
  ...MARGIN.map((feature): Wanted => ({ feature })),
  { feature: 'revenue-record' },
]

/** Where on the detail page a feature can be looked at. */
export type FeatureTarget = 'candles' | 'institutional' | 'margin' | 'revenue'
const TARGETS: Readonly<Record<string, FeatureTarget>> = {
  foreign: 'institutional',
  trust: 'institutional',
  margin: 'margin',
  revenue: 'revenue',
}
export const targetOf = (family: string): FeatureTarget => TARGETS[family] ?? 'candles'
