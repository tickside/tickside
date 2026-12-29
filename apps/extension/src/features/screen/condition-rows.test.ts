import { describe, expect, it } from 'vitest'

import {
  addRow,
  change,
  conditionsOf,
  emptyRows,
  isTyped,
  moreAfter,
  nameOfRow,
  place,
  toggle,
  type ConditionRow,
} from './condition-rows'
import { catalogue, defaultsOf, restore, type Slots } from './screen-conditions'

const of = (feature: string, slots: Slots = {}) => defaultsOf(feature, slots)
const names = (rows: readonly ConditionRow[]) => rows.map(nameOfRow)
const picked = (rows: readonly ConditionRow[]) => names(rows.filter((row) => row.picked))

describe('emptyRows', () => {
  it('has a row for every condition there is, none of them picked', () => {
    const rows = emptyRows()
    expect(rows.map(({ condition }) => condition)).toEqual(
      catalogue().flatMap(({ entries }) => entries),
    )
    expect(new Set(rows.map(({ key }) => key)).size).toBe(rows.length)
    expect(conditionsOf(rows)).toEqual([])
  })
})

describe('place', () => {
  it('puts every condition kept in a row, and gives all of them back', () => {
    const kept = [
      of('above-ma', { days: 100 }),
      of('below-ma', { days: 20 }),
      of('above-ma', { days: 240 }),
      of('average-volume', { lots: 800 }),
      of('candle-doji', { within: 5 }),
      of('candle-long-up', { within: 2 }),
    ]
    const rows = place(emptyRows(), kept)
    const given = conditionsOf(rows)
    expect(given).toHaveLength(kept.length)
    expect(given).toEqual(expect.arrayContaining(kept))
    // What the catalogue has is still there to be picked beside them.
    expect(names(rows)).toEqual(expect.arrayContaining(names(emptyRows())))
    // As they are read back from this device.
    expect(restore(given)).toEqual(given)
  })

  it('leaves a row typed into where it is, and lets go of what is not asked for', () => {
    const typed = change(
      toggle(emptyRows(), 'above-ma:0'),
      'above-ma:0',
      of('above-ma', { days: 100 }),
    )
    const more = place(typed, [of('above-ma', { days: 100 }), of('kd-golden')])
    expect(more.find(({ key }) => key === 'above-ma:0')?.condition).toEqual(
      of('above-ma', { days: 100 }),
    )
    expect(place(more, [])).toEqual(emptyRows())
  })
})

describe('a bonus', () => {
  const surge = of('volume-surge')
  const bonus = { ...surge, bonus: true }
  it('stays one where it is placed, and is a must again once let go', () => {
    const rows = place(emptyRows(), [bonus])
    expect(conditionsOf(rows)).toEqual([bonus])
    expect(conditionsOf(place(rows, [surge]))).toEqual([surge])
    expect(toggle(rows, 'volume-surge:0')).toEqual(emptyRows())
  })
  it('gives way to the same asked for as a must, whichever comes first', () => {
    const month = of('above-ma')
    for (const [first, second] of [
      [true, false],
      [false, true],
    ]) {
      let rows = addRow(toggle(emptyRows(), 'above-ma:0'), 'above-ma')
      const { key } = rows.find((row) => row.preset === null)!
      rows = change(rows, 'above-ma:0', { ...month, bonus: first! })
      rows = change(rows, key, { ...month, bonus: second! })
      expect(conditionsOf(rows)).toEqual([{ ...month, bonus: false }])
    }
  })
})

describe('letting go', () => {
  it('takes the numbers of the catalogue again', () => {
    const typed = change(emptyRows(), 'volume-surge:0', of('volume-surge', { times: 4 }))
    expect(isTyped(typed.find(({ key }) => key === 'volume-surge:0')!)).toBe(true)
    // Its count would otherwise be of a number that is not shown.
    expect(toggle(typed, 'volume-surge:0')).toEqual(emptyRows())
  })
})

describe('typing', () => {
  it('passes by the numbers of another row without a trace', () => {
    const other = of('above-ma', { days: 20 })
    let rows = addRow(toggle(emptyRows(), 'above-ma:0'), 'above-ma')
    const { key } = rows.find((row) => row.preset === null)!
    for (const days of [18, 19, 20]) rows = change(rows, key, of('above-ma', { days }))
    // The same twice is one condition.
    expect(conditionsOf(rows)).toEqual([other])
    rows = change(rows, key, of('above-ma', { days: 21 }))
    expect(conditionsOf(rows)).toEqual([other, of('above-ma', { days: 21 })])
  })

  it('leaves another of the same name its own numbers', () => {
    const month = of('ma-cross-up', { within: 5, held: 30 })
    const rows = place(emptyRows(), [month, of('ma-cross-up', { days: 60, held: 20 })])
    const typed = change(rows, 'ma-cross-up:1', of('ma-cross-up', { days: 20, held: 20 }))
    expect(conditionsOf(typed)).toContainEqual(month)
    expect(typed.map(({ key }) => key)).toEqual(rows.map(({ key }) => key))
    // And both come back as they are kept.
    expect(conditionsOf(place(emptyRows(), conditionsOf(typed)))).toEqual(
      expect.arrayContaining(conditionsOf(typed)),
    )
  })
})

describe('addRow', () => {
  it('adds one picked, at a length not there yet, below the last of its kind', () => {
    let rows = emptyRows()
    for (let i = 0; i < 8; i++) rows = addRow(rows, 'above-ma')
    expect(picked(rows)).toHaveLength(8)
    expect(new Set(names(rows)).size).toBe(rows.length)
    expect(new Set(rows.map(({ key }) => key)).size).toBe(rows.length)
    const last = rows.findLastIndex(({ condition }) => condition.feature === 'above-ma')
    expect(moreAfter(rows, last).map(({ feature }) => feature)).toEqual(['above-ma', 'below-ma'])
  })

  it('is offered once for each kind that goes by a length', () => {
    const rows = emptyRows()
    const offered = rows.flatMap((_, i) => moreAfter(rows, i).map(({ feature }) => feature))
    expect(offered).toEqual([
      'ma-cross-up',
      'ma-cross-down',
      'above-ma',
      'below-ma',
      'new-high',
      'new-low',
    ])
  })

  it('is gone once let go', () => {
    const rows = addRow(emptyRows(), 'new-high')
    const added = rows.find((row) => row.picked)!
    expect(toggle(rows, added.key)).toEqual(emptyRows())
  })
})
