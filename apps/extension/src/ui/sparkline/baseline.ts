/**
 * Geometry for a series drawn against a zero line, e.g. a net position that swings between long
 * and short. The vertical range always includes zero, so the side of the line says the sign; x is
 * the index (one step per trading day). Coordinates are in a `width` × `height` view box.
 */
export interface BaselineGeometry {
  /** `x,y` pairs for a polyline. */
  line: string
  /** The line closed along the zero line, for the filled area. */
  area: string
  zeroY: number
  /** View-box x of point `i`. */
  x: (i: number) => number
}

export function baselineGeometry(
  values: readonly number[],
  width: number,
  height: number,
  pad = 1,
): BaselineGeometry | null {
  if (values.length < 2) return null
  const min = Math.min(0, ...values)
  const max = Math.max(0, ...values)
  const span = max - min || 1
  const x = (i: number) => (i / (values.length - 1)) * width
  const y = (v: number) => pad + (1 - (v - min) / span) * (height - pad * 2)
  const points = values.map((v, i) => `${x(i).toFixed(2)},${y(v).toFixed(2)}`)
  const zeroY = y(0)
  const z = zeroY.toFixed(2)
  return {
    line: points.join(' '),
    area: [`0,${z}`, ...points, `${width},${z}`].join(' '),
    zeroY,
    x,
  }
}

/** The index nearest to a pointer at `fraction` (0–1) of the width. */
export function indexAt(fraction: number, count: number): number {
  const clamped = Math.min(Math.max(fraction, 0), 1)
  return Math.round(clamped * (count - 1))
}
