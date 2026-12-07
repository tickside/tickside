import { describe, expect, it } from 'vitest'

import { downsampleMinMax, type TimedValue } from './series'

const series = (values: number[]): TimedValue[] => values.map((v, t) => ({ t, v }))

describe('downsampleMinMax', () => {
  it('returns short series unchanged', () => {
    const input = series([1, 2, 3])
    expect(downsampleMinMax(input, 10)).toEqual(input)
  })

  it('caps the point count', () => {
    const input = series(Array.from({ length: 270 }, (_, i) => Math.sin(i / 10)))
    expect(downsampleMinMax(input, 60).length).toBeLessThanOrEqual(60)
  })

  it('keeps extreme spikes that naive striding would skip', () => {
    const values = Array.from({ length: 300 }, () => 100)
    values[137] = 150
    values[201] = 50
    const out = downsampleMinMax(series(values), 40).map((p) => p.v)
    expect(Math.max(...out)).toBe(150)
    expect(Math.min(...out)).toBe(50)
  })

  it('stays in time order and ends on the latest point', () => {
    const input = series(Array.from({ length: 500 }, (_, i) => (i * 7919) % 101))
    const out = downsampleMinMax(input, 50)
    expect(out.every((p, i) => i === 0 || p.t > out[i - 1]!.t)).toBe(true)
    expect(out.at(-1)).toEqual(input.at(-1))
  })
})
