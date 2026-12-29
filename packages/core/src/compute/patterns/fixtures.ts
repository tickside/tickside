import type { Bars } from './bars'
import type { Drawing } from './outline'

/** Made-up bars for the tests of patterns. */
const dateOf = (n: number) =>
  new Date(Date.UTC(2026, 0, 1) + n * 86_400_000).toISOString().slice(0, 10)

/** Bars whose closes follow `drawing` (0–1) over `length` days, between 100 and 100 + `height`. */
export function follow(drawing: Drawing, length: number, { height = 30, before = 0 } = {}): Bars {
  const at = (x: number) => {
    const k = Math.max(0, drawing.findIndex(([, ,], i) => i > 0 && drawing[i]![0] >= x) - 1)
    const [a, b] = [drawing[k]!, drawing[k + 1]!]
    return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])
  }
  const own = Array.from({ length }, (_, i) => 100 + height * at(i / (length - 1)))
  // Whatever came before is no part of it.
  const lead = Array.from({ length: before }, (_, i) => own[0]! + (i % 2 ? 1 : -1))
  return bars([...lead, ...own])
}
export const bars = (close: number[], reach = 0.2): Bars => ({
  date: close.map((_, i) => dateOf(i)),
  open: Float64Array.from(close),
  high: Float64Array.from(close, (c) => c + reach),
  low: Float64Array.from(close, (c) => c - reach),
  close: Float64Array.from(close),
  volume: Float64Array.from(close, () => 1000),
})

/** Between two lines, turning at each in turn `times` times; the last turn is at the last bar. */
export function between(
  upper: readonly [number, number],
  lower: readonly [number, number],
  { length = 61, times = 7 } = {},
): Bars {
  const leg = (length - 1) / (times - 1)
  return bars(
    Array.from({ length }, (_, i) => {
      const x = i / (length - 1)
      const [top, bottom] = [
        upper[0] + (upper[1] - upper[0]) * x,
        lower[0] + (lower[1] - lower[0]) * x,
      ]
      const phase = (i / leg) % 2
      return bottom + (top - bottom) * (phase <= 1 ? phase : 2 - phase)
    }),
  )
}
