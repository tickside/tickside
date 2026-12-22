/**
 * Geometry for a plain line against a reference level (a put/call ratio against 100%, a holding
 * ratio against where it started), x by index. The vertical range always includes the reference,
 * so which side of it the line sits on is visible however far the series drifts. A `null` is a
 * point the source does not have: the line breaks there instead of bridging the gap or dropping to
 * zero. Coordinates are in a `width` × `height` view box.
 */
export interface LineGeometry {
  /**
   * `x,y` pairs for one polyline per unbroken run, oldest first. A run of one point repeats it,
   * so a round line cap draws it as a dot.
   */
  segments: string[]
  /** View-box y of the reference level. */
  referenceY: number
  /** View-box x of point `i`. */
  x: (i: number) => number
  min: number
  max: number
}

export function lineGeometry(
  values: readonly (number | null)[],
  width: number,
  height: number,
  reference: number,
  pad = 1,
  /**
   * The smallest range the height stands for: a series that barely moves (a holding ratio
   * changing by 0.05 points) stays nearly flat instead of filling the height like a large move.
   */
  minSpan = 0,
): LineGeometry | null {
  if (values.length < 2 || values.every((v) => v === null)) return null
  let [min, max] = [reference, reference]
  for (const v of values) {
    if (v === null) continue
    if (v < min) min = v
    if (v > max) max = v
  }
  if (max - min < minSpan) {
    const mid = (max + min) / 2
    ;[min, max] = [mid - minSpan / 2, mid + minSpan / 2]
  }
  const span = max - min || 1
  const x = (i: number) => (i / (values.length - 1)) * width
  const y = (v: number) => pad + (1 - (v - min) / span) * (height - pad * 2)
  return { segments: lineSegments(values, x, y), referenceY: y(reference), x, min, max }
}

/** {@link LineGeometry.segments} for values placed by `x` (their index) and `y`. */
export function lineSegments(
  values: readonly (number | null)[],
  x: (i: number) => number,
  y: (v: number) => number,
): string[] {
  const segments: string[] = []
  let run: string[] = []
  const close = () => {
    if (run.length === 1) run.push(run[0]!)
    if (run.length > 0) segments.push(run.join(' '))
    run = []
  }
  values.forEach((v, i) => {
    if (v === null) close()
    else run.push(`${x(i).toFixed(2)},${y(v).toFixed(2)}`)
  })
  close()
  return segments
}
