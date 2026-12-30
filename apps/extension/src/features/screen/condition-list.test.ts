import { describe, expect, it } from 'vitest'

import { cellsOf, isTyped, pickedIn, placeOf, putBack, withoutRepeats } from './condition-list'
import { catalogue, defaultsOf, type Slots } from './screen-conditions'

const of = (feature: string, slots: Slots = {}) => defaultsOf(feature, slots)
const [month, ten, surge, doji] = [
  of('above-ma'),
  of('above-ma', { days: 10 }),
  of('volume-surge'),
  of('candle-doji'),
]
const averages = catalogue().find(({ title }) => title === '均線')!

it('is found with its numbers first, and by its name where those are gone', () => {
  const [short, long] = [of('ma-cross-up', { held: 10 }), of('ma-cross-up', { held: 30 })]
  expect(placeOf([short, long], long)).toBe(1)
  expect(placeOf([doji, short], long)).toBe(1)
  expect(placeOf([ten], month)).toBeNull()
  expect(placeOf([ten], null)).toBeNull()
})

it('tells what a second press would not bring back', () => {
  expect(isTyped(surge)).toBe(false)
  expect(isTyped(of('above-ma', { days: 60 }))).toBe(false)
  for (const one of [ten, of('volume-surge', { times: 4 }), { ...surge, bonus: true }])
    expect(isTyped(one)).toBe(true)
})

describe('putBack', () => {
  it('has it where it was, beside what was picked since', () => {
    expect(putBack([surge, doji], [month], { at: 1 })).toEqual([surge, month, doji])
    expect(putBack([doji], [month, surge])).toEqual([doji, month, surge])
  })
  it('makes one picked anew give way to the numbers it had', () => {
    const typed = of('volume-surge', { times: 4 })
    expect(putBack([doji, surge], [typed], { at: 0 })).toEqual([typed, doji])
  })
  it('leaves another of the same name alone, there before or given numbers since', () => {
    const typed = of('volume-surge', { times: 4 })
    expect(putBack([surge], [typed], { stayed: [surge], at: 1 })).toEqual([surge, typed])
    expect(putBack([typed], [surge], { at: 0 })).toEqual([surge, typed])
  })
})

describe('withoutRepeats', () => {
  it('asks the same once, as a must if either is', () => {
    const bonus = { ...month, bonus: true }
    expect(withoutRepeats([bonus, doji, month])).toEqual([doji, month])
    expect(withoutRepeats([month, bonus, month])).toEqual([month])
  })
  it('leaves two of a name with other numbers alone', () => {
    const both = [of('ma-cross-up', { held: 30 }), of('ma-cross-up', { held: 10 })]
    expect(withoutRepeats(both)).toEqual(both)
  })
})

const shown = (picked: Parameters<typeof cellsOf>[1]) =>
  cellsOf(averages, picked)
    .flat()
    .flatMap((cell) => (cell?.own ? [cell] : []))

describe('cellsOf', () => {
  it('has one at numbers of its own after the rest, in its section alone', () => {
    expect(shown([month, ten, surge])).toEqual([
      { entry: month, own: month },
      { entry: ten, own: ten },
    ])
    expect(pickedIn(averages, [month, ten, surge])).toEqual([month, ten])
    const every = cellsOf(averages, []).map((group) => group.map((cell) => cell && cell.entry))
    expect(every).toEqual(averages.groups)
  })
  it('has a cell for each of two that go by one name', () => {
    const [first, second] = [of('ma-cross-up', { held: 30 }), of('ma-cross-up', { held: 10 })]
    // The one with the numbers of the catalogue is where the catalogue has it.
    expect(shown([first, second])).toEqual([
      { entry: second, own: second },
      { entry: first, own: first },
    ])
  })
})
