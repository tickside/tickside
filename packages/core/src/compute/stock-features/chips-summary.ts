import { findFeatures, type Found, type Wanted } from './find'
import type { StockHistory } from './history'

/** What a stock's chips amount to taken together (ADR 0027). Facts, not what the price will do. */
export interface ChipsSummary {
  /** At most one per family. */
  found: Found[]
  /**
   * `up` or `down` when at least two of the large investors stand on that side and none on the
   * other, `split` when they are on both; `null` when there is too little to call it either.
   */
  lean: 'up' | 'down' | 'split' | null
}

/** How the group trades says more over days than the one day does. */
const flows = (group: string): Wanted[] =>
  ['run', 'turn', 'record'].flatMap((kind) =>
    ['buy', 'sell'].map((side) => ({ feature: `${group}-${side}-${kind}`, once: group })),
  )
const WANTED: readonly Wanted[] = [
  ...flows('foreign'),
  ...flows('trust'),
  { feature: 'brokers-buying' },
  { feature: 'brokers-selling' },
  { feature: 'holders-rising' },
  { feature: 'holders-falling' },
  { feature: 'margin-up' },
  { feature: 'margin-down' },
]
/**
 * The top branches are where the institutions trade: beside one of them on the same side they are
 * its own orders seen again (2317 on 2026-12-22), not another voice that agrees.
 */
const INSTITUTIONS = ['foreign', 'trust']

export function chipsSummary(history: StockHistory): ChipsSummary {
  // Margin that began from nothing grew by no percentage there is to tell, and mostly by a few lots.
  const found = findFeatures(history, WANTED).filter(({ facts }) =>
    facts.every(({ value }) => value !== Infinity),
  )
  const voices = (side: 'up' | 'down') => {
    const families = found.filter((f) => f.side === side).map((f) => f.family)
    const seen = families.some((family) => INSTITUTIONS.includes(family))
    return families.filter((family) => !(seen && family === 'brokers')).length
  }
  const [up, down] = [voices('up'), voices('down')]
  return {
    found,
    lean: up > 0 && down > 0 ? 'split' : up > 1 ? 'up' : down > 1 ? 'down' : null,
  }
}
