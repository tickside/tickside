import { describe, expect, it } from 'vitest'

import type { BreadthReading } from '@tickside/core/compute/readings'

import { breadthLine, futuresLine, type StateText } from './state-lines'

/** As read, the stressed words in brackets. */
const read = (text: StateText | null) =>
  text?.map((part) => (typeof part === 'string' ? part : `[${part.strong}]`)).join('') ?? null

describe('futuresLine', () => {
  it('stresses the position and how unusual its size is', () => {
    const grew = { kind: 'grew', contracts: 11_737 } as const
    expect(
      read(
        futuresLine({ side: 'short', contracts: 105_166, level: 'near-largest', change5: grew }),
      ),
    ).toBe('外資[淨空單 105,166 口]，[接近一年來最多]；近 5 日增加 11,737 口。')
    expect(
      read(futuresLine({ side: 'long', contracts: 900, level: null, change5: { kind: 'turned' } })),
    ).toBe('外資[淨多單 900 口]；近 5 日才轉為淨多單。')
  })

  it('does not remark on an ordinary size, or on no position', () => {
    expect(
      read(futuresLine({ side: 'short', contracts: 900, level: 'middle', change5: null })),
    ).toBe('外資[淨空單 900 口]。')
    expect(futuresLine({ side: 'flat', contracts: 0, level: null, change5: null })).toBeNull()
  })
})

const line = (index: BreadthReading['index'], share: BreadthReading['share']) =>
  read(breadthLine({ span: 20, period: 20, index, share }, '加權'))

describe('breadthLine', () => {
  const up = { change: 0.031, direction: 'up' } as const
  const down = { change: -0.031, direction: 'down' } as const
  const still = { change: 0.004, direction: 'flat' } as const
  const fell = { from: 0.62, to: 0.41, direction: 'down' } as const
  const same = { from: 0.52, to: 0.49, direction: 'flat' } as const

  it('stresses only that most stocks did not go with the index', () => {
    expect(line(up, fell)).toBe('加權近 20 日漲 3.1%，[站上 20 日線的股票卻從 62% 降到 41%]。')
    expect(line(up, same)).toBe(
      '加權近 20 日漲 3.1%，[站上 20 日線的股票沒有跟著變多]（52% → 49%）。',
    )
    // A little along with it is not the same as not at all.
    expect(line(down, same)).toBe('加權近 20 日跌 3.1%，[站上 20 日線的股票只從 52% 降到 49%]。')
    expect(line(up, { from: 0.4, to: 0.495, direction: 'flat' })).toContain('只從 40% 升到 50%')
    expect(line(down, { from: 0.491, to: 0.494, direction: 'flat' })).toContain('沒有跟著變少')
    expect(line(down, fell)).toBe('加權近 20 日跌 3.1%，站上 20 日線的股票從 62% 降到 41%。')
    expect(line(still, fell)).toBe('加權近 20 日漲跌不大，站上 20 日線的股票從 62% 降到 41%。')
  })

  it('says nothing when neither moved', () => {
    expect(line(still, same)).toBeNull()
  })
})
