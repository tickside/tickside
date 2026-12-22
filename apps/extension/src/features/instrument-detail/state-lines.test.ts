import { describe, expect, it } from 'vitest'

import type { BreadthReading, FlowReading } from '@tickside/core/compute/readings'

import { breadthLine, futuresLine, institutionalLine } from './state-lines'

describe('futuresLine', () => {
  it('names the side, its size within the year, and which way it is going', () => {
    expect(
      futuresLine({
        side: 'short',
        contracts: 105_166,
        level: 'near-largest',
        change5: { kind: 'grew', contracts: 11_737 },
      }),
    ).toBe('外資淨空單 105,166 口，接近一年來最多；近 5 日增加 11,737 口。')
    expect(
      futuresLine({ side: 'long', contracts: 900, level: null, change5: { kind: 'turned' } }),
    ).toBe('外資淨多單 900 口；5 個交易日前還不是淨多單。')
  })
})

const flow = (over: Partial<FlowReading>): FlowReading => ({
  group: 'foreign',
  side: 'sell',
  lots: 3200,
  run: { days: 1, lots: 3200, whole: false },
  ended: null,
  record: false,
  ...over,
})
const line = (...flows: FlowReading[]) => institutionalLine({ flows, opposed: false, full: true })

describe('institutionalLine', () => {
  it('tells a run, a turn and a record apart', () => {
    expect(line(flow({ run: { days: 4, lots: 9800, whole: false } }))).toBe(
      '外資連賣 4 天，共 9,800 張。',
    )
    const ended = { side: 'buy', days: 8, whole: false } as const
    expect(line(flow({ ended }))).toBe('外資連買 8 天後，最近一天賣超 3,200 張。')
    expect(line(flow({ ended: { ...ended, whole: true }, side: 'none', lots: 0 }))).toBe(
      '外資連買至少 8 天後，最近一天買賣相抵。',
    )
    expect(line(flow({ side: 'buy', record: true }))).toBe(
      '外資買超 3,200 張，是近 60 日單日最大。',
    )
    expect(line(flow({ record: true, run: { days: 4, lots: 9800, whole: true } }))).toBe(
      '外資連賣至少 4 天，共 9,800 張，最近一天 3,200 張是近 60 日單日最大。',
    )
  })

  it('points out opposite sides', () => {
    const flows = [
      flow({ run: { days: 4, lots: 9800, whole: false } }),
      flow({ group: 'trust', side: 'buy', run: { days: 3, lots: 700, whole: false } }),
    ]
    expect(institutionalLine({ flows, opposed: true, full: true })).toBe(
      '外資連賣 4 天，共 9,800 張；投信連買 3 天，共 700 張，兩者方向相反。',
    )
  })

  it('says so when there is nothing, claiming no more than the history shows', () => {
    expect(line()).toBe(
      '外資、投信都沒有連續 3 天以上買超或賣超，單日的量也沒有超過近 60 日的最大量。',
    )
    expect(institutionalLine({ flows: [], opposed: false, full: false })).not.toContain('單日')
  })
})

const reading = (
  index: BreadthReading['index'],
  share: BreadthReading['share'],
): BreadthReading => ({ span: 20, period: 20, index, share })

describe('breadthLine', () => {
  it('stresses only that the two went opposite ways', () => {
    const fell = { from: 0.62, to: 0.41, direction: 'down' } as const
    expect(breadthLine(reading({ change: 0.031, direction: 'up' }, fell), '加權')).toBe(
      '加權近 20 日漲 3.1%，站上 20 日線的股票卻從 62% 降到 41%。',
    )
    expect(breadthLine(reading({ change: -0.031, direction: 'down' }, fell), '櫃買')).toBe(
      '櫃買近 20 日跌 3.1%，站上 20 日線的股票從 62% 降到 41%。',
    )
    expect(breadthLine(reading({ change: 0.004, direction: 'flat' }, fell), '加權')).toBe(
      '加權近 20 日漲跌不到 1%，站上 20 日線的股票從 62% 降到 41%。',
    )
  })

  it('does not call a small change a move', () => {
    const flat = { from: 0.52, to: 0.49, direction: 'flat' } as const
    expect(breadthLine(reading({ change: 0.031, direction: 'up' }, flat), '加權')).toBe(
      '加權近 20 日漲 3.1%，站上 20 日線的股票和 20 日前差不多（52% → 49%）。',
    )
  })
})
