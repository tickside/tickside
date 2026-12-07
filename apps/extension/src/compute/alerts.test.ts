import { describe, expect, it } from 'vitest'

import type { Alert, AlertCondition } from '@/domain/alerts'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'

import type { Sample } from './alert-metrics'
import { evaluateAlerts, pairKey, shouldNotify } from './alerts'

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
