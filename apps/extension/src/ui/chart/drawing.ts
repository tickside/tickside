/** Straight lines over the candles (a chart pattern), a price for each of the chart's bars. */
export interface ChartDrawing {
  lines: readonly (readonly (number | null)[])[]
  /** Dashed, with its price on the axis. */
  level: readonly (number | null)[] | null
}

/** Bars by their place on the chart, as lightweight-charts counts them (fractions are allowed). */
export interface BarRange {
  from: number
  to: number
}

/** Before the first bar of what is shown, against its own length: what it came from. */
const LEAD = 0.15
/** Free after the last bar, as at the start. */
const AFTER = 2

/** The bars that any of `lines` runs over. */
export function extentOf(lines: readonly (readonly (number | null)[])[]): BarRange | null {
  let extent: BarRange | null = null
  for (const line of lines) {
    const from = line.findIndex((value) => value !== null)
    if (from < 0) continue
    const to = line.findLastIndex((value) => value !== null)
    extent = extent
      ? { from: Math.min(extent.from, from), to: Math.max(extent.to, to) }
      : { from, to }
  }
  return extent
}

/**
 * What to move `visible` to so that all of `wanted` shows; `null` where it does already. What can
 * stay does: the end that shows it, or else how many bars there are.
 */
export function rangeShowing(visible: BarRange | null, wanted: BarRange): BarRange | null {
  if (visible && visible.from <= wanted.from && visible.to >= wanted.to) return null
  const start = wanted.from - (wanted.to - wanted.from) * LEAD
  if (!visible) return { from: start, to: wanted.to + AFTER }
  const endShows = visible.to >= wanted.to && visible.from <= wanted.to
  const to = endShows ? visible.to : wanted.to + AFTER
  const width = endShows ? 0 : visible.to - visible.from
  return { from: Math.min(start, to - width), to }
}
