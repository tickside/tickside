/**
 * Geometry for a plain line against a reference level (a put/call ratio against 100%), x by
 * index. The vertical range always includes the reference, so which side of it the line sits on
 * is visible however far the series drifts. Coordinates are in a `width` × `height` view box.
 */
export interface LineGeometry {
  /** `x,y` pairs for a polyline. */
  line: string
  /** View-box y of the reference level. */
  referenceY: number
  /** View-box x of point `i`. */
  x: (i: number) => number
  min: number
  max: number
}

export function lineGeometry(
  values: readonly number[],
  width: number,
  height: number,
  reference: number,
  pad = 1,
): LineGeometry | null {
  if (values.length < 2) return null
  let [min, max] = [reference, reference]
  for (const v of values) {
    if (v < min) min = v
    if (v > max) max = v
  }
  const span = max - min || 1
  const x = (i: number) => (i / (values.length - 1)) * width
  const y = (v: number) => pad + (1 - (v - min) / span) * (height - pad * 2)
  return {
    line: values.map((v, i) => `${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(' '),
    referenceY: y(reference),
    x,
    min,
    max,
  }
}
