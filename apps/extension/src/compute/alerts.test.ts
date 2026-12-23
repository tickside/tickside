import { describe, expect, it } from 'vitest'

import type { Alert, AlertCondition } from '@/domain/alerts'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'

import type { Sample } from './alert-metrics'
import {
  evaluateAlerts,
  evaluatePostClose,
  judgedMark,
  pairKey,
  shouldNotify,
  type PostCloseInput,
} from './alerts'

const quote = (id: InstrumentId, price: number | null, extra: Partial<Quote> = {}): Quote => ({
  id,
  name: id,
  price,
  prevClose: 100,
  open: null,
  high: null,
  low: null,
  volume: null,
  limitUp: 110,
  limitDown: 90,
  bids: [],
  asks: [],
  time: 0,
  ...extra,
})

const NOW = new Date('2026-12-03T10:00:00+08:00').getTime()
const MIN = 60_000

const alert = (id: string, conditions: AlertCondition[], extra: Partial<Alert> = {}): Alert => ({
  id,
  target: { kind: 'instruments', ids: ['tse:2330'] },
  conditions,
  repeat: 'once',
  cooldownMinutes: 10,
  enabled: true,
  muted: [],
  fired: {},
  createdAt: 0,
  ...extra,
})

/** A Taipei time as epoch ms. */
const at = (iso: string) => new Date(`${iso}+08:00`).getTime()

describe('shouldNotify', () => {
  const id: InstrumentId = 'tse:2330'

  it('once: until the instrument has notified', () => {
    expect(shouldNotify(alert('a', []), id, true, NOW)).toBe(true)
    expect(shouldNotify(alert('a', [], { fired: { [id]: NOW - MIN } }), id, false, NOW)).toBe(false)
  })

  it('daily: once per calendar day of the market', () => {
    const daily = (fired: number) => alert('a', [], { repeat: 'daily', fired: { [id]: fired } })
    expect(shouldNotify(daily(NOW - 30 * MIN), id, true, NOW)).toBe(false)
    // Yesterday 13:00 Taipei: a new day.
    expect(shouldNotify(daily(NOW - 21 * 60 * MIN), id, true, NOW)).toBe(true)
  })

  it('daily: a US overnight session belongs to the next trading day (ADR 0016)', () => {
    const us: InstrumentId = 'us:AAPL'
    // Fired Monday 15:00 New York (Tuesday 04:00 Taipei).
    const fired = new Date('2026-12-07T15:00:00-05:00').getTime()
    const daily = alert('a', [], { repeat: 'daily', fired: { [us]: fired } })
    // Monday's post-market is the same trading day; Monday 21:30 is Tuesday's overnight.
    expect(shouldNotify(daily, us, true, new Date('2026-12-07T19:00:00-05:00').getTime())).toBe(
      false,
    )
    expect(shouldNotify(daily, us, true, new Date('2026-12-07T21:30:00-05:00').getTime())).toBe(
      true,
    )
    // Fired in that overnight session, Tuesday's regular session is the same day.
    const overnight = alert('a', [], {
      repeat: 'daily',
      fired: { [us]: new Date('2026-12-07T21:30:00-05:00').getTime() },
    })
    expect(shouldNotify(overnight, us, true, new Date('2026-12-08T10:00:00-05:00').getTime())).toBe(
      false,
    )
  })

  it('daily: a futures night session belongs to the next trading day', () => {
    const fut: InstrumentId = 'fut:WTX&'
    const daily = (fired: string) =>
      alert('a', [], { repeat: 'daily', fired: { [fut]: at(fired) } })
    // Fired Monday 10:00 (Monday); Monday 15:00 opens Tuesday's night session.
    expect(shouldNotify(daily('2026-12-07T10:00'), fut, true, at('2026-12-07T15:00'))).toBe(true)
    // Fired Friday night (Monday's): Monday's day session is the same trading day.
    expect(shouldNotify(daily('2026-12-04T20:00'), fut, true, at('2026-12-07T10:00'))).toBe(false)
  })

  it('rearm: only when the conditions start to hold again, after the cool-down', () => {
    const rearm = (fired?: number) =>
      alert('a', [], { repeat: 'rearm', cooldownMinutes: 10, fired: fired ? { [id]: fired } : {} })
    expect(shouldNotify(rearm(), id, false, NOW)).toBe(true)
    // Still holding since the last check: no repeat.
    expect(shouldNotify(rearm(NOW - 60 * MIN), id, true, NOW)).toBe(false)
    // Held again, but within the cool-down.
    expect(shouldNotify(rearm(NOW - 5 * MIN), id, false, NOW)).toBe(false)
    expect(shouldNotify(rearm(NOW - 10 * MIN), id, false, NOW)).toBe(true)
  })
})

const above = (value: number): AlertCondition => ({ metric: 'price', op: 'gte', value })

describe('evaluateAlerts', () => {
  it('checks every listed instrument that has a quote, and requires all conditions', () => {
    const both = alert('a', [above(100), { metric: 'change', op: 'gte', value: 0.05 }], {
      target: { kind: 'instruments', ids: ['tse:2330', 'tse:2317', 'tse:2454'] },
    })
    const { firings } = evaluateAlerts({
      alerts: [both],
      members: new Map([['a', ['tse:2330', 'tse:2317', 'tse:2454']]]),
      quotes: {
        'tse:2330': quote('tse:2330', 106), // both hold
        'tse:2317': quote('tse:2317', 101), // price only
        // tse:2454: no quote (not in session): skipped
      },
      samples: {},
      held: new Set(),
      now: NOW,
    })
    expect(firings.map((f) => f.instrumentId)).toEqual(['tse:2330'])
    expect(firings[0]!.values[1]).toBeCloseTo(0.06)
  })

  it('remembers what held, so a `rearm` alert waits for the conditions to clear', () => {
    const rearm = alert('r', [above(100)], { repeat: 'rearm' })
    const run = (price: number, held: Set<string>, fired: Alert['fired'] = {}) =>
      evaluateAlerts({
        alerts: [{ ...rearm, fired }],
        members: new Map([['r', ['tse:2330']]]),
        quotes: { 'tse:2330': quote('tse:2330', price) },
        samples: {},
        held,
        now: NOW,
      })
    const first = run(101, new Set())
    expect(first.firings).toHaveLength(1)
    expect(first.held).toEqual(new Set([pairKey('r', 'tse:2330')]))
    const fired = { 'tse:2330': NOW - 20 * MIN }
    expect(run(102, first.held, fired).firings).toHaveLength(0)
    const cleared = run(99, first.held, fired)
    expect(cleared.held.size).toBe(0)
    expect(run(101, cleared.held, fired).firings).toHaveLength(1)
  })

  describe('US extended hours (ADR 0016)', () => {
    const us: InstrumentId = 'us:AAPL'
    // Closed at 200 on Monday; 盤前 Tuesday at 212 (+6 % on the close).
    const close = new Date('2026-12-07T16:00:00-05:00').getTime()
    const trade = new Date('2026-12-08T08:00:00-05:00').getTime()
    const usQuote = quote(us, 200, {
      prevClose: 190,
      high: 205,
      volume: 1000,
      time: close,
      extended: { session: '盤前', price: 212, time: trade, change: 12 },
    })
    const run = (alerts: Alert[], held = new Set<string>(), extendedOnly = new Set([us])) =>
      evaluateAlerts({
        alerts,
        members: new Map(alerts.map((a) => [a.id, [us]])),
        quotes: { [us]: usQuote },
        samples: {},
        held,
        extendedOnly,
        now: trade + MIN,
      })
    const target = { kind: 'instruments', ids: [us] } as const

    it('judges price and change on the extended trade, against the regular close', () => {
      const up = { metric: 'change', op: 'gte', value: 0.05 } as const
      const { firings } = run([
        alert('p', [above(210)], { target, extendedHours: true }),
        alert('c', [up], { target, extendedHours: true }),
      ])
      expect(firings.map((f) => f.alert.id)).toEqual(['p', 'c'])
      expect(firings[0]!.values).toEqual([212])
      // 212 / 200 − 1, not against the previous close (190).
      expect(firings[1]!.values[0]).toBeCloseTo(0.06)
      expect(firings[1]).toMatchObject({ session: '盤前', quote: { price: 212, prevClose: 200 } })
    })

    it('leaves alerts without the option unchecked, keeping what held', () => {
      const plain = alert('a', [above(1)], { target })
      const { firings, held } = run([plain], new Set([pairKey('a', us)]))
      expect(firings).toHaveLength(0)
      expect(held).toEqual(new Set([pairKey('a', us)]))
      // The regular quote (200) holds for ≥ 150, but unchecked nothing fires or becomes held.
      const regular = run([alert('b', [above(150)], { target })])
      expect(regular.firings).toHaveLength(0)
      expect(regular.held.size).toBe(0)
    })

    it('does not judge day figures on an extended trade', () => {
      const highs = alert('h', [above(1), { metric: 'volume', op: 'gte', value: 1 }], {
        target,
        extendedHours: true,
      })
      expect(run([highs]).firings).toHaveLength(0)
    })

    it('skips a quote without a paired trade', () => {
      const { extended: _, ...bare } = usQuote
      const { firings, held } = evaluateAlerts({
        alerts: [alert('p', [above(1)], { target, extendedHours: true })],
        members: new Map([['p', [us]]]),
        quotes: { [us]: bare },
        samples: {},
        held: new Set([pairKey('p', us)]),
        extendedOnly: new Set([us]),
        now: trade,
      })
      expect(firings).toHaveLength(0)
      expect(held).toEqual(new Set([pairKey('p', us)]))
    })

    it("does not judge an earlier day's trade again once the overnight session dates the next", () => {
      // Monday 19:59 post-market at 212; Monday 21:01 is Tuesday's overnight, no trade yet.
      const evening = new Date('2026-12-07T19:59:00-05:00').getTime()
      const stale = quote(us, 200, {
        time: close,
        extended: { session: '盤後', price: 212, time: evening, change: 12 },
      })
      const daily = alert('p', [above(210)], { target, extendedHours: true, repeat: 'daily' })
      const judge = (now: number) =>
        evaluateAlerts({
          alerts: [daily],
          members: new Map([['p', [us]]]),
          quotes: { [us]: stale },
          samples: {},
          held: new Set([pairKey('p', us)]),
          extendedOnly: new Set([us]),
          now,
        })
      expect(judge(evening + MIN).firings).toHaveLength(1)
      const overnight = judge(new Date('2026-12-07T21:01:00-05:00').getTime())
      expect(overnight.firings).toHaveLength(0)
      expect(overnight.held).toEqual(new Set([pairKey('p', us)]))
    })

    it("waits for today's regular quote after the pre-market, keeping what held", () => {
      // 09:26: the regular window has begun but Yahoo still shows Monday's close (200).
      const rearm = alert('r', [above(210)], { target, extendedHours: true, repeat: 'rearm' })
      const { firings, held } = evaluateAlerts({
        alerts: [rearm],
        members: new Map([['r', [us]]]),
        quotes: { [us]: usQuote },
        samples: {},
        held: new Set([pairKey('r', us)]),
        now: new Date('2026-12-08T09:26:00-05:00').getTime(),
      })
      expect(firings).toHaveLength(0)
      expect(held).toEqual(new Set([pairKey('r', us)]))
    })

    it('uses the regular quote during the regular session', () => {
      // Tuesday 11:00, today's regular trade at 206; the pre-market's 212 is not what it judges.
      const today = new Date('2026-12-08T11:00:00-05:00').getTime()
      const { firings, held } = evaluateAlerts({
        alerts: [alert('p', [above(205)], { target, extendedHours: true })],
        members: new Map([['p', [us]]]),
        quotes: { [us]: { ...usQuote, price: 206, time: today } },
        samples: {},
        held: new Set(),
        now: today + MIN,
      })
      expect(firings[0]!.values).toEqual([206])
      expect(held).toEqual(new Set([pairKey('p', us)]))
    })
  })

  it('keeps the state of pairs not checked this time, but drops deleted alerts', () => {
    const { held } = evaluateAlerts({
      alerts: [alert('a', [above(1)])],
      members: new Map([['a', ['tse:2330']]]),
      quotes: {},
      samples: {},
      held: new Set([pairKey('a', 'tse:2330'), pairKey('gone', 'tse:2330')]),
      now: NOW,
    })
    expect(held).toEqual(new Set([pairKey('a', 'tse:2330')]))
  })

  it('feeds earlier samples to event metrics', () => {
    const opened = alert('o', [{ metric: 'limit-up-opened', op: 'true' }])
    const samples: Partial<Record<InstrumentId, Sample[]>> = {
      'tse:2330': [{ t: NOW - 30_000, price: 110, high: 110, low: 100, atLimitUp: true }],
    }
    const { firings } = evaluateAlerts({
      alerts: [opened],
      members: new Map([['o', ['tse:2330']]]),
      quotes: { 'tse:2330': quote('tse:2330', 109.5) },
      samples,
      held: new Set(),
      now: NOW,
    })
    expect(firings).toHaveLength(1)
  })
})

const POST_ID: InstrumentId = 'tse:2330'
const chipNet = (date: string, foreign: number) => ({
  date: [date],
  foreign: [foreign],
  trust: [0],
})
const bigBuy = (repeat: Alert['repeat'] = 'once', value = 1000) =>
  alert('p', [{ metric: 'foreign-net', op: 'gte', value }], { repeat })
const marginOf = (dates: string[]) => ({
  [POST_ID]: { date: dates, balance: dates.map((_, i) => i * 10) },
})

describe('evaluatePostClose', () => {
  const id: InstrumentId = 'tse:2330'
  /** One check, feeding the previous result back in. */
  function check(
    alerts: Alert[],
    foreign: Record<string, number>,
    previous: { judged: Record<string, string>; held: Set<string> } = {
      judged: {},
      held: new Set(),
    },
    extra: Partial<PostCloseInput> = {},
  ) {
    const [date, value] = Object.entries(foreign)[0]!
    return evaluatePostClose({
      alerts,
      members: new Map(alerts.map((a) => [a.id, [id]])),
      institutional: { [id]: chipNet(date, value) },
      margin: {},
      judged: previous.judged,
      held: previous.held,
      since: '2026-12-02',
      now: NOW,
      ...extra,
    })
  }

  it('judges a data date once, and the next date again', () => {
    const daily = [bigBuy('daily')]
    const first = check(daily, { '2026-12-03': 1500 })
    expect(first.firings).toHaveLength(1)
    expect(first.firings[0]!.dataDate).toBe('2026-12-03')
    expect(check(daily, { '2026-12-03': 1500 }, first).firings).toHaveLength(0)
    // 每天一次 counts data dates: the next date notifies even on the same calendar day.
    const fired = [{ ...bigBuy('daily'), fired: { [id]: NOW } }]
    expect(check(fired, { '2026-12-04': 1500 }, first).firings).toHaveLength(1)
  })

  it('notifies 每次成立 on a date that holds after one that did not', () => {
    const rearm = [bigBuy('rearm')]
    const d3 = check(rearm, { '2026-12-03': 1500 })
    const d4 = check(rearm, { '2026-12-04': 1600 }, d3)
    expect(d4.firings).toHaveLength(0)
    const d5 = check(rearm, { '2026-12-05': 10 }, d4)
    expect(check(rearm, { '2026-12-08': 1200 }, d5).firings).toHaveLength(1)
  })

  it('does not notify the same date again after a disable, but does after an edit', () => {
    const once = [bigBuy('once')]
    const judged = check(once, { '2026-12-03': 500 })
    expect(judged.firings).toHaveLength(0)
    // Disabled: no members; the mark stays.
    const disabled = evaluatePostClose({
      alerts: once,
      members: new Map([['p', []]]),
      institutional: {},
      margin: {},
      judged: judged.judged,
      held: judged.held,
      since: '2026-12-02',
      now: NOW,
    })
    expect(disabled.judged).toEqual(judged.judged)
    // Re-enabled with the same data: nothing new.
    expect(check(once, { '2026-12-03': 500 }, disabled).firings).toHaveLength(0)
    // The threshold lowered to 100: the same date is judged again and holds.
    expect(check([bigBuy('once', 100)], { '2026-12-03': 500 }, disabled).firings).toHaveLength(1)
  })

  it('forgets the marks of deleted alerts', () => {
    const first = check([bigBuy()], { '2026-12-03': 500 })
    expect(check([], { '2026-12-03': 500 }, first).judged).toEqual({})
  })

  it('announces data from `since` on, not older', () => {
    expect(check([bigBuy()], { '2026-12-02': 1500 }).firings).toHaveLength(1)
    const stale = check([bigBuy()], { '2026-12-01': 1500 })
    expect(stale.firings).toHaveLength(0)
    expect(stale.judged[pairKey('p', id)]).toBe(judgedMark('2026-12-01', bigBuy()))
  })

  it('waits until both chip levels have the same date', () => {
    const both = [
      alert('p', [
        { metric: 'foreign-net', op: 'gte', value: 1000 },
        { metric: 'margin-change', op: 'gte', value: 0 },
      ]),
    ]
    const behind = check(both, { '2026-12-03': 1500 }, undefined, {
      margin: marginOf(['2026-12-01', '2026-12-02']),
    })
    expect(behind.firings).toHaveLength(0)
    expect(behind.judged).toEqual({})
    const level = check(both, { '2026-12-03': 1500 }, behind, {
      margin: marginOf(['2026-12-02', '2026-12-03']),
    })
    expect(level.firings.map((f) => f.dataDate)).toEqual(['2026-12-03'])
  })

  it('ignores session alerts, and session checks ignore post-close alerts', () => {
    const session = alert('s', [{ metric: 'price', op: 'gte', value: 1 }])
    expect(check([session], { '2026-12-03': 1500 }).firings).toHaveLength(0)
    const { firings } = evaluateAlerts({
      alerts: [bigBuy()],
      members: new Map([['p', [id]]]),
      quotes: { [id]: quote(id, 100) },
      samples: {},
      held: new Set(),
      now: NOW,
    })
    expect(firings).toHaveLength(0)
  })
})
