import { describe, expect, it } from 'vitest'

import {
  addRow,
  candlesWithin,
  change,
  conditionOf,
  conditionsOf,
  emptyRows,
  pick,
  place,
  shownOf,
  type ConditionRow,
} from './condition-rows'
import { catalogue, defaultsOf, restore, type Slots } from './screen-conditions'

const of = (feature: string, slots: Slots = {}) => defaultsOf(feature, slots)
const picked = (rows: readonly ConditionRow[]) =>
  Object.fromEntries(rows.flatMap((row) => (row.picked === null ? [] : [[row.key, row.picked]])))
const rowOf = (rows: readonly ConditionRow[], key: string) => rows.find((row) => row.key === key)!

describe('emptyRows', () => {
  it('has a place for every condition there is, opposites in one row', () => {
    const rows = emptyRows()
    const offered = catalogue().flatMap(({ entries }) => entries.map(({ feature }) => feature))
    const placed = rows.flatMap(({ sides }) => sides.map(({ condition }) => condition.feature))
    expect(new Set(placed)).toEqual(new Set(offered))
    expect(new Set(rows.map(({ key }) => key)).size).toBe(rows.length)
    // A side called by a name of its own, or two of them could not be told apart.
    for (const { sides } of rows)
      expect(new Set(sides.map(({ label }) => label)).size).toBe(sides.length)
    expect(rowOf(rows, 'above-ma:1').sides.map(({ condition }) => condition)).toEqual([
      of('above-ma', { days: 60 }),
      of('below-ma', { days: 60 }),
    ])
  })
})

describe('place', () => {
  it('puts every condition kept in a row, and gives all of them back', () => {
    const kept = [
      of('above-ma', { days: 100 }),
      of('below-ma', { days: 20 }),
      of('above-ma', { days: 240 }),
      of('above-ma', { days: 5 }),
      of('average-volume', { lots: 800 }),
    ]
    const rows = place(emptyRows(), kept)
    const given = conditionsOf(rows)
    expect(given).toHaveLength(kept.length)
    expect(given).toEqual(expect.arrayContaining(kept))
    // 20 days has its own row; 100 goes to that of 60, the others below them.
    expect(conditionOf(rowOf(rows, 'above-ma:0'))).toEqual(of('below-ma', { days: 20 }))
    expect(conditionOf(rowOf(rows, 'above-ma:1'))).toEqual(of('above-ma', { days: 100 }))
    // As they are read back from this device.
    expect(restore(given)).toEqual(given)
  })
})

describe('a row', () => {
  it('is put to use by a number typed, and keeps it when let go', () => {
    const typed = change(emptyRows(), 'above-ma:1', of('above-ma', { days: 100 }))
    expect(picked(typed)).toEqual({ 'above-ma:1': 0 })
    const off = pick(typed, 'above-ma:1', 0)
    expect(picked(off)).toEqual({})
    expect(shownOf(rowOf(off, 'above-ma:1')).slots).toEqual({ days: 100 })
  })

  it('goes by the same numbers on both sides, as only one set is shown', () => {
    const typed = change(emptyRows(), 'kd-golden:0', of('kd-golden', { period: 6 }))
    expect(conditionOf(rowOf(pick(typed, 'kd-golden:0', 1), 'kd-golden:0'))).toEqual(
      of('kd-dead', { period: 6 }),
    )
    for (const { sides } of [...emptyRows(), ...typed])
      expect(sides.map(({ condition }) => condition.slots)).toEqual(
        sides.map(() => sides[0]!.condition.slots),
      )
  })

  it('takes over from another that asks for the same', () => {
    let rows = pick(pick(emptyRows(), 'above-ma:0', 0), 'above-ma:1', 0)
    rows = change(rows, 'above-ma:0', of('above-ma', { days: 60 }))
    expect(picked(rows)).toEqual({ 'above-ma:0': 0 })
    // The opposite is something else.
    expect(picked(pick(rows, 'above-ma:1', 1))).toEqual({ 'above-ma:0': 0, 'above-ma:1': 1 })
  })

  it('can be had once more, right below, as a row of its own', () => {
    const rows = addRow(emptyRows(), 'above-ma:0')
    const keys = rows.map(({ key }) => key)
    expect(keys.indexOf('above-ma:2')).toBe(keys.indexOf('above-ma:1') + 1)
    const both = change(rows, 'above-ma:2', of('above-ma', { days: 120 }))
    expect(picked(both)).toEqual({ 'above-ma:2': 0 })
    expect(new Set(addRow(both, 'above-ma:0').map(({ key }) => key)).size).toBe(rows.length + 1)
  })
})

const days = (rows: readonly ConditionRow[], key: string) => shownOf(rowOf(rows, key)).slots.within
describe('the days of a candlestick', () => {
  const doji = 'candle-doji:0'

  it('are one number for all, which picks none by itself', () => {
    const rows = candlesWithin(pick(emptyRows(), doji, 0), 3)
    expect(picked(rows)).toEqual({ [doji]: 0 })
    expect(conditionsOf(pick(rows, 'candle-long-up:0', 0)).map(({ slots }) => slots)).toEqual([
      { within: 3 },
      { within: 3 },
    ])
    // Of candlesticks alone: 站上 has days of the same name.
    expect(days(rows, 'ma-cross-up:0')).toBe(1)
  })

  it('are those kept, also for one picked next', () => {
    const rows = place(emptyRows(), [of('candle-doji', { within: 5 })])
    expect(days(rows, 'candle-long-up:0')).toBe(5)
  })
})
