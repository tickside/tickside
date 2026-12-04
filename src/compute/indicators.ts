/**
 * Technical indicators as pure functions over plain number arrays. Outputs are aligned with the
 * input: `result[i]` belongs to `values[i]`, and is `null` until enough history exists.
 */
export type Series = (number | null)[]

/** Simple moving average. */
export function sma(values: readonly number[], period: number): Series {
  if (period < 1) throw new RangeError('period must be ≥ 1')
  const out: Series = Array.from({ length: values.length }, () => null)
  let sum = 0
  for (let i = 0; i < values.length; i++) {
    sum += values[i]!
    if (i >= period) sum -= values[i - period]!
    if (i >= period - 1) out[i] = sum / period
  }
  return out
}

/** Exponential moving average, seeded with the SMA of the first `period` values. */
export function ema(values: readonly number[], period: number): Series {
  if (period < 1) throw new RangeError('period must be ≥ 1')
  const out: Series = Array.from({ length: values.length }, () => null)
  if (values.length < period) return out
  const k = 2 / (period + 1)
  let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period
  out[period - 1] = prev
  for (let i = period; i < values.length; i++) {
    prev = values[i]! * k + prev * (1 - k)
    out[i] = prev
  }
  return out
}

/**
 * The value that leaves an N-period average on the next bar ("扣抵值") and whether the next
 * close must beat it for the average to rise: the average rises iff next close > deducted value.
 */
export function maDeduction(values: readonly number[], period: number): number | null {
  const index = values.length - period
  return index >= 0 ? values[index]! : null
}
