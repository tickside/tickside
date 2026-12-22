import { describe, expect, it } from 'vitest'

import type { FlowRun, StockChange } from '@tickside/core/compute/stock-changes'
import type { MonthlyRevenue } from '@tickside/core/domain/fundamentals'
import { changeText, type ChangeRow, type ChangesView } from '@/features/watchlist/changes'

import { signalsOf, type SignalsInput } from './signals'

const ID = 'tse:2330'
const TODAY = '2026-12-22'
const YESTERDAY = '2026-12-21'

const row = (change: StockChange, over: Partial<ChangeRow> = {}): ChangeRow => ({
  ...changeText(change, { open: false }),
  change,
  target: 'candles',
  earlier: false,
  date: null,
  ...over,
})
const viewOf = (rows: ChangeRow[], list: 'stocks' | 'following' = 'stocks'): ChangesView => ({
  day: TODAY,
  isToday: true,
  stocks: [],
  following: [],
  [list]: rows.length > 0 ? [{ id: ID, name: '台積電', rows, held: false, brief: null }] : [],
  changed: 0,
  checking: false,
  gaps: [],
  priceOnly: false,
  notYet: [],
})
const signals = (over: Partial<SignalsInput>) =>
  signalsOf({
    id: ID,
    view: viewOf([]),
    chips: null,
    chipsFrom: YESTERDAY,
    revenue: [],
    ...over,
  })
const tags = (...changes: StockChange[]) =>
  signals({ view: viewOf(changes.map((change) => row(change))) }).map(({ text, tone }) => [
    text,
    tone,
  ])

const move = (ratio: number): StockChange => ({ kind: 'move', ratio, times: 3 })
const relative = (ratio: number, excess: number, market: number): StockChange => ({
  kind: 'relative',
  ratio,
  excess,
  market,
  peers: null,
  expected: ratio - excess,
  times: 3,
  index: 'tse:t00',
  sector: null,
})
const run = (over: Partial<FlowRun> = {}): FlowRun => ({
  group: 'foreign',
  side: 'buy',
  days: 12,
  lots: 34_567,
  whole: false,
  ...over,
})
const revenue = (latest: number): MonthlyRevenue[] =>
  Array.from({ length: 60 }, (_, n) => ({
    month: n === 0 ? '2026-11' : '2025-01',
    revenue: n === 0 ? latest : 20e9,
    ytd: null,
    mom: null,
    yoy: 0.245,
    ytdYoy: null,
  }))

describe('signalsOf', () => {
  it('is empty on an ordinary day', () => {
    expect(signals({ revenue: revenue(19e9) })).toEqual([])
  })

  it('puts each change in a few words, coloured by the side it favours', () => {
    expect(
      tags(
        { kind: 'extreme', span: '1y', side: 'high' },
        { kind: 'ma-cross', days: 60, side: 'down' },
        { kind: 'volume', times: 3.24 },
        { kind: 'flow-turn', group: 'trust', side: 'sell', after: 8 },
        { kind: 'flow-record', group: 'foreign', side: 'buy', lots: 9000 },
        { kind: 'margin-record', side: 'up', lots: 5000 },
      ),
    ).toEqual([
      ['創一年新高', 'up'],
      ['跌破季線', 'down'],
      ['爆量 3.2 倍', 'none'],
      ['投信轉賣', 'down'],
      ['外資大買', 'up'],
      ['融資大增', 'none'],
    ])
  })

  it('calls only a large move large, however rare a small one is', () => {
    expect(tags(move(-0.0029), move(0.012), move(0.045), move(-0.045))).toEqual([
      ['跌 0.29%', 'down'],
      ['漲 1.20%', 'up'],
      ['大漲', 'up'],
      ['大跌', 'down'],
    ])
  })

  it('says how a move stands against the market without contradicting the price', () => {
    expect(
      tags(
        relative(0.02, 0.04, -0.02),
        relative(-0.02, -0.04, 0.02),
        relative(0.05, 0.03, 0.02),
        // The market fell, but this one would not have gone with it.
        relative(0.099, 0.098, -0.022),
        relative(-0.05, -0.03, -0.02),
        relative(-0.001, 0.03, -0.03),
        relative(0.001, -0.03, 0.03),
      ),
    ).toEqual([
      ['逆勢上漲', 'up'],
      ['逆勢下跌', 'down'],
      ['相對強勢', 'up'],
      ['相對強勢', 'up'],
      ['相對弱勢', 'down'],
      ['相對抗跌', 'none'],
      ['漲勢落後', 'none'],
    ])
  })

  it('keeps what came with the market: the average was broken all the same', () => {
    const rows = [row({ kind: 'ma-cross', days: 20, side: 'down', follows: true })]
    expect(signals({ view: viewOf(rows, 'following') })).toMatchObject([{ text: '跌破月線' }])
  })

  it('shows a run with its day, and drops one that is out of date', () => {
    expect(signals({ chips: { date: TODAY, runs: [run()] } })).toMatchObject([
      { text: '外資連買 12 天', tone: 'up', detail: '這段期間共買超 34,567 張', date: null },
    ])
    const earlier = { date: YESTERDAY, runs: [run({ side: 'sell', days: 65, whole: true })] }
    expect(signals({ chips: earlier })).toMatchObject([
      { text: '外資連賣 65 天以上', tone: 'down', date: YESTERDAY },
    ])
    expect(signals({ chips: { ...earlier, date: '2026-12-18' } })).toEqual([])
  })

  it('names the month of a record revenue and the years it was compared with', () => {
    expect(signals({ revenue: revenue(25e9) })).toMatchObject([
      {
        text: '11 月營收新高',
        title: '11 月營收創近 5 年新高',
        detail: '250.0 億元，年增 +24.5%',
        target: 'revenue',
      },
    ])
  })

  it('puts today first and what the previous session did last', () => {
    const rows = [
      row({ kind: 'extreme', span: '1y', side: 'high' }),
      row(
        { kind: 'flow-turn', group: 'trust', side: 'buy', after: 6 },
        { earlier: true, date: YESTERDAY },
      ),
    ]
    expect(
      signals({
        view: viewOf(rows),
        chips: { date: YESTERDAY, runs: [run()] },
        revenue: revenue(25e9),
      }).map(({ text }) => text),
    ).toEqual(['創一年新高', '外資連買 12 天', '11 月營收新高', '投信轉買'])
  })
})
