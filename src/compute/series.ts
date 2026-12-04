/** A value at a point in time (epoch seconds), e.g. a close price. */
export interface TimedValue {
  t: number
  v: number
}

/**
 * Reduces a series to at most `maxPoints` while keeping its visual shape: the range is split into
 * equal buckets and each keeps its minimum and maximum in time order, so spikes survive. Used for
 * sparklines, where a 270-point intraday series would be wasted on a 60 px wide line.
 */
export function downsampleMinMax(points: readonly TimedValue[], maxPoints: number): TimedValue[] {
  if (points.length <= maxPoints || maxPoints < 4) return [...points]
  const bucketCount = Math.floor(maxPoints / 2)
  const size = points.length / bucketCount
  const result: TimedValue[] = []
  for (let b = 0; b < bucketCount; b++) {
    const start = Math.floor(b * size)
    const end = Math.min(points.length, Math.floor((b + 1) * size))
    let min = points[start]!
    let max = points[start]!
    for (let i = start + 1; i < end; i++) {
      const p = points[i]!
      if (p.v < min.v) min = p
      if (p.v > max.v) max = p
    }
    if (min === max) result.push(min)
    else result.push(...(min.t < max.t ? [min, max] : [max, min]))
  }
  // Always end on the latest point: it is the current price the sparkline must agree with.
  const last = points.at(-1)!
  if (result.at(-1) !== last) result[result.length - 1] = last
  return result
}
