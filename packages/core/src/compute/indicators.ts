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

/**
 * Stochastic oscillator as Taiwanese charting software computes it: RSV over `period` bars, then
 * K = ⅔·K′ + ⅓·RSV and D = ⅔·D′ + ⅓·K, both starting from 50 on the first full window. A window
 * with no range (high = low) counts as RSV 50.
 */
export function kd(
  highs: readonly number[],
  lows: readonly number[],
  closes: readonly number[],
  period = 9,
): { k: Series; d: Series } {
  if (period < 1) throw new RangeError('period must be ≥ 1')
  const k: Series = Array.from({ length: closes.length }, () => null)
  const d: Series = Array.from({ length: closes.length }, () => null)
  let prevK = 50
  let prevD = 50
  for (let i = period - 1; i < closes.length; i++) {
    let high = -Infinity
    let low = Infinity
    for (let j = i - period + 1; j <= i; j++) {
      high = Math.max(high, highs[j]!)
      low = Math.min(low, lows[j]!)
    }
    const rsv = high === low ? 50 : ((closes[i]! - low) / (high - low)) * 100
    prevK = (prevK * 2) / 3 + rsv / 3
    prevD = (prevD * 2) / 3 + prevK / 3
    k[i] = prevK
    d[i] = prevD
  }
  return { k, d }
}

/**
 * MACD as Taiwanese software labels it: DIF = EMA(fast) − EMA(slow), MACD = EMA(signal) of DIF,
 * OSC = DIF − MACD.
 */
export function macd(
  closes: readonly number[],
  fast = 12,
  slow = 26,
  signal = 9,
): { dif: Series; macd: Series; osc: Series } {
  const fastEma = ema(closes, fast)
  const slowEma = ema(closes, slow)
  const dif: Series = closes.map((_, i) => {
    const a = fastEma[i]
    const b = slowEma[i]
    return a == null || b == null ? null : a - b
  })
  const start = dif.findIndex((value) => value !== null)
  const signalLine: Series = Array.from({ length: closes.length }, () => null)
  if (start >= 0) {
    // DIF has no gaps once it starts: both EMAs are defined from the slow period on.
    const tail = ema(
      dif.slice(start).map((value) => value ?? 0),
      signal,
    )
    tail.forEach((value, i) => (signalLine[start + i] = value))
  }
  const osc: Series = dif.map((value, i) => {
    const s = signalLine[i]
    return value == null || s == null ? null : value - s
  })
  return { dif, macd: signalLine, osc }
}

/** Relative strength index with Wilder's smoothing. A window without losses is 100. */
export function rsi(closes: readonly number[], period: number): Series {
  if (period < 1) throw new RangeError('period must be ≥ 1')
  const out: Series = Array.from({ length: closes.length }, () => null)
  if (closes.length <= period) return out
  let gain = 0
  let loss = 0
  for (let i = 1; i <= period; i++) {
    const delta = closes[i]! - closes[i - 1]!
    gain += Math.max(delta, 0)
    loss += Math.max(-delta, 0)
  }
  gain /= period
  loss /= period
  const value = () => (loss === 0 ? 100 : 100 - 100 / (1 + gain / loss))
  out[period] = value()
  for (let i = period + 1; i < closes.length; i++) {
    const delta = closes[i]! - closes[i - 1]!
    gain = (gain * (period - 1) + Math.max(delta, 0)) / period
    loss = (loss * (period - 1) + Math.max(-delta, 0)) / period
    out[i] = value()
  }
  return out
}

/** Bollinger bands: SMA ± `width` population standard deviations. */
export function bollinger(
  closes: readonly number[],
  period = 20,
  width = 2,
): { mid: Series; upper: Series; lower: Series } {
  const mid = sma(closes, period)
  const upper: Series = Array.from({ length: closes.length }, () => null)
  const lower: Series = Array.from({ length: closes.length }, () => null)
  for (let i = period - 1; i < closes.length; i++) {
    const mean = mid[i]!
    let variance = 0
    for (let j = i - period + 1; j <= i; j++) variance += (closes[j]! - mean) ** 2
    const sd = Math.sqrt(variance / period)
    upper[i] = mean + width * sd
    lower[i] = mean - width * sd
  }
  return { mid, upper, lower }
}

/**
 * Average true range with Wilder's smoothing. True range is the largest of high − low,
 * |high − previous close| and |low − previous close|; the first bar has no previous close.
 */
export function atr(
  highs: readonly number[],
  lows: readonly number[],
  closes: readonly number[],
  period = 14,
): Series {
  if (period < 1) throw new RangeError('period must be ≥ 1')
  const out: Series = Array.from({ length: closes.length }, () => null)
  if (closes.length <= period) return out
  const trueRange = (i: number) =>
    Math.max(
      highs[i]! - lows[i]!,
      Math.abs(highs[i]! - closes[i - 1]!),
      Math.abs(lows[i]! - closes[i - 1]!),
    )
  let value = 0
  for (let i = 1; i <= period; i++) value += trueRange(i)
  value /= period
  out[period] = value
  for (let i = period + 1; i < closes.length; i++) {
    value = (value * (period - 1) + trueRange(i)) / period
    out[i] = value
  }
  return out
}

/** On-balance volume: running total adding up-day volume and subtracting down-day volume. */
export function obv(closes: readonly number[], volumes: readonly number[]): Series {
  let total = 0
  return closes.map((close, i) => {
    if (i > 0) total += Math.sign(close - closes[i - 1]!) * volumes[i]!
    return total
  })
}

/** 乖離率: how far the close sits from its N-period SMA, as a ratio (0.05 = 5 % above). */
export function bias(closes: readonly number[], period: number): Series {
  const average = sma(closes, period)
  return closes.map((close, i) => {
    const mean = average[i]
    return mean == null || mean === 0 ? null : close / mean - 1
  })
}

/**
 * Commodity channel index: how far the typical price (high, low and close averaged) is from its
 * average, against its usual distance from it; 0 where the price does not move at all.
 */
export function cci(
  highs: readonly number[],
  lows: readonly number[],
  closes: readonly number[],
  period = 14,
): Series {
  const typical = closes.map((close, i) => (highs[i]! + lows[i]! + close) / 3)
  return sma(typical, period).map((mean, i) => {
    if (mean === null) return null
    let away = 0
    for (let j = i - period + 1; j <= i; j++) away += Math.abs(typical[j]! - mean)
    // Averages leave float dust, which would count as a move.
    const usual = away / period
    return usual <= Math.abs(mean) * 1e-9 ? 0 : (typical[i]! - mean) / (0.015 * usual)
  })
}
