// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Drawing } from '@tickside/core/compute/patterns/outline'

import DrawPad from './DrawPad.vue'

const VEE: Drawing = [
  [0, 0.9],
  [0.5, 0.1],
  [1, 0.8],
]
// The pad is 356 wide where nothing is measured, 152 high, with 14 around.
const x = (value: number) => 14 + value * 328
const y = (value: number) => 138 - value * 124

function show(points: Drawing) {
  const wrapper = mount(DrawPad, { props: { points }, attachTo: document.body })
  const pad = wrapper.get('svg[role=group]')
  vi.spyOn(pad.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 356, 152))
  pad.element.setPointerCapture = () => {}
  const send = (type: string, [a, b]: readonly [number, number]) =>
    pad.trigger(type, { button: 0, pointerId: 1, clientX: x(a), clientY: y(b) })
  const drag = async (...path: (readonly [number, number])[]) => {
    await send('pointerdown', path[0]!)
    for (const point of path.slice(1)) await send('pointermove', point)
    await send('pointerup', path.at(-1)!)
  }
  const committed = () => wrapper.emitted<[Drawing]>('commit')?.map(([line]) => line) ?? []
  const key = (index: number, options: Record<string, unknown>) =>
    wrapper.findAll('[role=slider]')[index]!.trigger('keydown', options)
  return { wrapper, drag, key, committed }
}
afterEach(() => document.body.replaceChildren())

/** Many steps between turns, as a pointer sends them. */
const along = (...turns: (readonly [number, number])[]) =>
  turns.flatMap(([a, b], k) => {
    const next = turns[k + 1]
    if (!next) return [[a, b] as const]
    return Array.from(
      { length: 10 },
      (_, i) => [a + ((next[0] - a) * i) / 10, b + ((next[1] - b) * i) / 10] as const,
    )
  })

describe('DrawPad by pointer', () => {
  it('draws a new line across the pad, followed while it is drawn', async () => {
    const { wrapper, drag, committed } = show([])
    await drag(...along([0.1, 0.8], [0.4, 0.2], [0.9, 0.7]))
    expect(wrapper.emitted('live')!.length).toBeGreaterThan(5)
    const [line] = committed()
    expect(line).toHaveLength(3)
    expect([line![0]![0], line![2]![0]]).toEqual([0, 1])
  })

  it('moves the turning point it takes hold of, and leaves the others', async () => {
    const { drag, committed } = show(VEE)
    await drag([0.5, 0.1], [0.55, 0.2], [0.6, 0.3])
    const [line] = committed()
    expect(line![1]![0]).toBeCloseTo(0.6)
    expect(line![1]![1]).toBeCloseTo(0.3)
    expect([line![0], line![2]]).toEqual([VEE[0], VEE[2]])
  })

  it('takes a stroke begun on an end for a new line, not for moving the end', async () => {
    const { drag, committed } = show(VEE)
    await drag(...along([0, 0.9], [0.3, 0.2], [0.6, 0.6], [1, 0.1]))
    expect(committed()[0]).toHaveLength(4)
  })

  it('adds a point where the line is pressed, and says so when a stroke is no use', async () => {
    const { wrapper, drag, committed } = show(VEE)
    await drag([0.25, 0.5])
    expect(committed()[0]).toHaveLength(4)
    expect(wrapper.text()).not.toContain('再畫')
    // Too short to be a line: the old one stays, and there is a word on it.
    await drag([0.3, 0.9], [0.33, 0.95])
    expect(committed()).toHaveLength(1)
    expect(wrapper.emitted('live')!.at(-1)).toEqual([null])
    expect(wrapper.text()).toMatch(/太短|太平/)
  })
})

describe('DrawPad by keyboard', () => {
  it('moves, adds and removes turning points', async () => {
    const { key, committed } = show(VEE)
    await key(1, { key: 'ArrowUp' })
    await key(1, { key: 'ArrowRight' })
    await key(1, { key: 'Enter' })
    await key(1, { key: 'Delete' })
    const [up, right, added, removed] = committed()
    expect(up![1]![1]).toBeCloseTo(0.14)
    expect(right![1]![0]).toBeCloseTo(0.54)
    expect(added).toHaveLength(4)
    expect(removed).toEqual([VEE[0], VEE[2]])
  })

  it('leaves the ends in place', async () => {
    const { key, committed } = show(VEE)
    await key(0, { key: 'Delete' })
    await key(2, { key: 'ArrowRight' })
    expect(committed().every((line) => line.length === 3 && line[2]![0] === 1)).toBe(true)
  })
})
