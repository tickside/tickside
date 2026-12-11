import { changeRatio, type Quote } from '../domain/quote'
import { limitState } from './quote-metrics'

/** How a group of stocks (a sector, concept or business group) moves today. */
export interface GroupBreadth {
  /** Securities with a price today; the others (no trade yet) are left out of every figure. */
  traded: number
  up: number
  down: number
  flat: number
  limitUp: number
  limitDown: number
  /** Mean of the members' change ratios, each weighing the same; `null` with none traded. */
  meanChange: number | null
  /** Middle change ratio (mean of the middle two for an even count). */
  medianChange: number | null
}

export function groupBreadth(quotes: readonly Quote[]): GroupBreadth {
  const ratios: number[] = []
  const breadth = { traded: 0, up: 0, down: 0, flat: 0, limitUp: 0, limitDown: 0 }
  for (const quote of quotes) {
    const ratio = changeRatio(quote)
    if (quote.price === null || ratio === null) continue
    breadth.traded++
    ratios.push(ratio)
    if (ratio > 0) breadth.up++
    else if (ratio < 0) breadth.down++
    else breadth.flat++
    const limit = limitState(quote)
    if (limit === 'limit-up') breadth.limitUp++
    else if (limit === 'limit-down') breadth.limitDown++
  }
  const sorted = ratios.toSorted((a, b) => a - b)
  const mid = sorted.length >> 1
  return {
    ...breadth,
    meanChange: ratios.length > 0 ? ratios.reduce((sum, r) => sum + r, 0) / ratios.length : null,
    medianChange:
      sorted.length === 0
        ? null
        : sorted.length % 2 === 1
          ? sorted[mid]!
          : (sorted[mid - 1]! + sorted[mid]!) / 2,
  }
}
