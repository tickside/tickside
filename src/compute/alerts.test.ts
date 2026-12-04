import { describe, expect, it } from 'vitest'

import type { Alert, AlertCondition } from '@/domain/alerts'
import type { InstrumentId } from '@/domain/instrument'
import type { Quote } from '@/domain/quote'

import { conditionHolds, dueAlerts, nextPreviousState } from './alerts'

const quote = (price: number | null, extra: Partial<Quote> = {}): Quote => ({
  id: 'tse:2330',
  name: '台積電',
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

const holds = (condition: AlertCondition, price: number | null, wasLimitUp?: boolean) =>
  conditionHolds(
    condition,
    quote(price),
    wasLimitUp === undefined ? undefined : { atLimitUp: wasLimitUp },
  )

describe('conditionHolds', () => {
  it('compares price thresholds inclusively', () => {
    expect(holds({ kind: 'price-above', price: 105 }, 105)).toBe(true)
    expect(holds({ kind: 'price-above', price: 105 }, 104.5)).toBe(false)
    expect(holds({ kind: 'price-below', price: 95 }, 95)).toBe(true)
    expect(holds({ kind: 'price-below', price: 95 }, 96)).toBe(false)
  })

  it('compares the change against the previous close', () => {
    expect(holds({ kind: 'change-above', ratio: 0.05 }, 105)).toBe(true)
    expect(holds({ kind: 'change-above', ratio: 0.05 }, 104)).toBe(false)
    expect(holds({ kind: 'change-below', ratio: -0.03 }, 97)).toBe(true)
    expect(holds({ kind: 'change-below', ratio: -0.03 }, 98)).toBe(false)
  })

  it('detects limit up / down', () => {
    expect(holds({ kind: 'limit-up' }, 110)).toBe(true)
    expect(holds({ kind: 'limit-up' }, 109.5)).toBe(false)
    expect(holds({ kind: 'limit-down' }, 90)).toBe(true)
  })

  it('reports a limit-up opening only after a check that saw the limit', () => {
    expect(holds({ kind: 'limit-up-opened' }, 109.5, true)).toBe(true)
    expect(holds({ kind: 'limit-up-opened' }, 110, true)).toBe(false) // still at the limit
    expect(holds({ kind: 'limit-up-opened' }, 109.5, false)).toBe(false) // never was
    expect(holds({ kind: 'limit-up-opened' }, 109.5)).toBe(false) // unknown history
  })

  it('never fires before the first trade', () => {
    expect(holds({ kind: 'price-below', price: 95 }, null)).toBe(false)
  })
})

const alert = (
  id: string,
  instrumentId: InstrumentId,
  condition: AlertCondition,
  firedAt: number | null = null,
): Alert => ({
  id,
  instrumentId,
  condition,
  createdAt: 0,
  firedAt,
})

describe('dueAlerts', () => {
  it('returns unfired alerts whose condition holds for a quoted instrument', () => {
    const alerts = [
      alert('a', 'tse:2330', { kind: 'price-above', price: 100 }),
      alert('b', 'tse:2330', { kind: 'price-above', price: 100 }, 123), // already fired
      alert('c', 'tse:2317', { kind: 'price-above', price: 1 }), // no quote this time
      alert('d', 'tse:2330', { kind: 'price-below', price: 50 }), // does not hold
    ]
    expect(dueAlerts(alerts, { 'tse:2330': quote(101) }, {}).map((a) => a.id)).toEqual(['a'])
  })

  it('carries the limit-up state from one check to the next', () => {
    const opened = [alert('o', 'tse:2330', { kind: 'limit-up-opened' })]
    const first = { 'tse:2330': quote(110) }
    expect(dueAlerts(opened, first, {})).toEqual([])
    const remembered = nextPreviousState(first)
    expect(dueAlerts(opened, { 'tse:2330': quote(108) }, remembered).map((a) => a.id)).toEqual([
      'o',
    ])
  })
})
