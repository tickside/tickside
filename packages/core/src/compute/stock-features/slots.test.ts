import { describe, expect, it } from 'vitest'

import { FEATURES } from './features'
import { boundedBy, defaultSlots, usableSlots } from './slots'

describe('usableSlots', () => {
  it('brings each number within what can be asked, and fills in the rest', () => {
    expect(usableSlots('above-ma', { days: 9999 })).toEqual({ days: 240 })
    expect(usableSlots('above-ma', { days: 20.4 })).toEqual({ days: 20 })
    expect(usableSlots('above-ma', { days: Number.NaN, more: 1 })).toEqual({ days: 20 })
    expect(usableSlots('volume-surge', { times: 3.25 })).toEqual({ times: 3.25, days: 20 })
    expect(usableSlots('of a newer version', {})).toBeNull()
  })

  it('takes none of numbers that make no sense together', () => {
    const usual = defaultSlots(FEATURES.get('ma-bullish')!)
    expect(usableSlots('ma-bullish', { short: 20, middle: 20, long: 60 })).toEqual(usual)
    expect(usableSlots('macd-golden', { fast: 30, slow: 12 })).toMatchObject({ fast: 12, slow: 26 })
    expect(usableSlots('pe-between', { from: 30, to: 10 })).toEqual({ from: 0, to: 15 })
    expect(usableSlots('pe-between', { from: 10, to: 10 })).toEqual({ from: 10, to: 10 })
  })
})

it('leaves a number only the room that those beside it do', () => {
  const { min, max } = boundedBy(FEATURES.get('ma-bullish')!, 'middle', {
    short: 15,
    middle: 20,
    long: 41,
  })
  expect([min, max]).toEqual([16, 40])
})

describe('the registry', () => {
  const all = [...FEATURES.values()]

  it('has every default usable as it is', () => {
    const changed = all.filter(
      (one) => JSON.stringify(usableSlots(one.id, {})) !== JSON.stringify(defaultSlots(one)),
    )
    expect(changed).toEqual([])
  })

  it('says of slots that are compared with each other how they go together', () => {
    const silent = all.filter(({ slots, ascending = [], range = [] }) => {
      const said = new Set([...ascending, ...range])
      const together = [
        ['short', 'middle', 'long'],
        ['fast', 'slow'],
        ['from', 'to'],
      ].filter((keys) => keys.every((key) => slots[key]))
      return together.flat().some((key) => !said.has(key)) || [...said].some((key) => !slots[key])
    })
    expect(silent.map(({ id }) => id)).toEqual([])
  })
})
