import { describe, expect, it } from 'vitest'

import {
  another,
  cellsMatching,
  cellsOf,
  isTyped,
  pickedIn,
  placeOf,
  putBack,
  withMore,
  withoutRepeats,
} from './condition-list'
import type { Slots } from '@tickside/core/compute/stock-features/slots'
import { catalogue, conditionText, defaultsOf } from './screen-conditions'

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

const names = (picked: Parameters<typeof cellsOf>[1]) =>
  cellsOf(averages, picked)
    .flat()
    .map((cell) => cell && conditionText(cell.own ?? cell.entry).name)

describe('cellsOf', () => {
  it('has one at numbers of its own under the one it came from and on its side', () => {
    const at = names([]).indexOf('在季線之上')
    expect(names([ten]).slice(at, at + 4)).toEqual([
      '在季線之上',
      '在季線之下',
      '在 10 日線之上',
      null,
    ])
    const below = names([of('below-ma', { days: 10 })])
    expect(below.slice(at + 2, at + 4)).toEqual([null, '在 10 日線之下'])
    // Nothing else moves out of its pair.
    expect(names([ten]).toSpliced(at + 2, 2)).toEqual(names([]).concat(null))
  })
  it('has those of both sides beside each other from the top, the shortest first', () => {
    const at = names([]).indexOf('在季線之上')
    const [up, down] = [
      (days: number) => of('above-ma', { days }),
      (days: number) => of('below-ma', { days }),
    ]
    const picked = [down(10), down(5), down(240), up(120), down(120), up(10), up(5)]
    expect(names(picked).slice(at + 2, at + 10)).toEqual([
      '在 5 日線之上',
      '在 5 日線之下',
      '在 10 日線之上',
      '在 10 日線之下',
      '在半年線之上',
      '在半年線之下',
      null,
      '在年線之下',
    ])
    // Not a line each where the lengths differ.
    expect(names([up(5), down(240)]).slice(at + 2, at + 4)).toEqual(['在 5 日線之上', '在年線之下'])
  })
  it('has one at numbers of its own once, in its section alone', () => {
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

const lines = (title: string, picked: Parameters<typeof cellsOf>[1]) =>
  withMore(
    cellsOf(
      catalogue().find((one) => one.title === title)!,
      picked,
    ),
  )
    .flat()
    .map(
      (cell) =>
        cell && ('more' in cell ? `＋${cell.more}` : conditionText(cell.own ?? cell.entry).name),
    )

describe('withMore', () => {
  it('has a line to add by under the last of its kind, each side under its own', () => {
    const plain = lines('均線', [])
    expect(plain.filter((name) => name?.startsWith('＋'))).toHaveLength(4)
    const at = plain.indexOf('在季線之上')
    expect(plain.slice(at, at + 4)).toEqual([
      '在季線之上',
      '在季線之下',
      '＋在其他均線之上',
      '＋在其他均線之下',
    ])
    // Under those added too.
    const added = lines('均線', [ten])
    expect(added.slice(at + 2, at + 6)).toEqual([
      '在 10 日線之上',
      null,
      '＋在其他均線之上',
      '＋在其他均線之下',
    ])
    expect(lines('價格', [])).toEqual(expect.arrayContaining(['＋其他天數新高', '＋其他天數新低']))
    expect(lines('成交量', []).some((name) => name?.startsWith('＋'))).toBe(false)
  })
  it('begins at the usual lengths, never at one there is already', () => {
    let picked: Parameters<typeof cellsOf>[1] = []
    for (let i = 0; i < 6; i++) picked = [...picked, another('above-ma', picked)!]
    const days = picked.map(({ slots }) => slots['days'])
    expect(days.slice(0, 4)).toEqual([10, 5, 120, 240])
    expect(new Set([...days, 20, 60]).size).toBe(8)
  })
})

describe('cellsMatching', () => {
  const chips = catalogue().find(({ title }) => title === '籌碼')!
  const found = (term: string, section = chips, picked: Parameters<typeof cellsOf>[1] = []) =>
    cellsMatching(term, section, picked).map((group) =>
      group.map((cell) => cell && conditionText(cell.own ?? cell.entry).name),
    )
  it('keeps opposites side by side, and fills up where only one side is meant', () => {
    expect(found('外資連')[0]).toEqual(['外資連買', '外資連賣'])
    expect(found('連買')).toEqual([['外資連買'], ['投信連買'], ['主力連買']])
    // 在季線之上 is on the left: the other side is left out, not closed up into its place.
    expect(found('均線之上', averages).flat()).not.toContain(null)
  })
  it('goes by every word, in any order, width and case', () => {
    const indicators = catalogue().find(({ title }) => title === '指標')!
    expect(found('交叉 ｋｄ 黃金', indicators)).toEqual([['KD 黃金交叉']])
    expect(found('外資 殖利率')).toEqual([])
  })
  it('finds one picked by the numbers it was given', () => {
    expect(found('10 日線', averages, [ten]).flat()).toEqual(['在 10 日線之上'])
  })
})
