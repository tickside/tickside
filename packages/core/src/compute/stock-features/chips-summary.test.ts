import { describe, expect, it } from 'vitest'

import { chipsSummary } from './chips-summary'
import type { StockHistory } from './history'

const date = (n: number) =>
  Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10))
const flows = (foreign: number[], trust = foreign.map(() => 0)): StockHistory => ({
  institutional: { date: date(foreign.length), foreign, trust },
})
const brokers = (net: number): StockHistory => ({
  brokers: { date: date(5), net: Array(5).fill(net), volume: Array(5).fill(100) },
})
const holders = (...major: number[]): StockHistory => ({
  holders: { date: date(major.length), major },
})
const rising = holders(0.5, 0.51, 0.52, 0.53, 0.54)
const read = (...parts: StockHistory[]) => {
  const { found, lean } = chipsSummary(Object.assign({}, ...parts))
  return { lean, ids: found.map(({ id }) => id) }
}

describe('chipsSummary', () => {
  it('calls a side when two of the large investors stand on it and none against', () => {
    expect(read(flows([5, 5, 5], [5, 5, 5]))).toMatchObject({ lean: 'up' })
    expect(read(flows([-5, -5, -5], [-5, -5, -5]))).toMatchObject({ lean: 'down' })
    expect(read(flows([5, 5, 5]), rising)).toEqual({
      lean: 'up',
      ids: ['foreign-buy-run', 'holders-rising'],
    })
    expect(read(flows([5, 5, 5]))).toMatchObject({ lean: null })
  })

  it('says they disagree rather than count who has more', () => {
    expect(read(flows([5, 5, 5], [-5, -5, -5]), rising)).toMatchObject({ lean: 'split' })
  })

  it('does not count an institution twice through the branches it trades at', () => {
    expect(read(flows([5, 5, 5]), brokers(20))).toEqual({
      lean: null,
      ids: ['foreign-buy-run', 'brokers-buying'],
    })
    expect(read(flows([0, 0, 0], [5, 5, 5]), brokers(20))).toMatchObject({ lean: null })
    expect(read(flows([5, 5, 5]), brokers(-20))).toMatchObject({ lean: 'split' })
    expect(read(brokers(20), rising)).toMatchObject({ lean: 'up' })
  })

  it('takes no side from margin, and has nothing to say without data', () => {
    const margin = { margin: { date: date(6), balance: [100, 100, 100, 100, 100, 150] } }
    expect(read(margin)).toEqual({ lean: null, ids: ['margin-up'] })
    const begun = { margin: { date: date(6), balance: [0, 0, 0, 0, 0, 3] } }
    expect(read(begun)).toEqual({ lean: null, ids: [] })
    expect(read()).toEqual({ lean: null, ids: [] })
  })
})
