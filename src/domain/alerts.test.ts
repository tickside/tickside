import { describe, expect, it } from 'vitest'

import {
  addAlert,
  AlertError,
  describeCondition,
  markFired,
  MAX_ALERTS,
  rearmAlert,
  removeAlert,
  restoreAlert,
} from './alerts'

const at = (id: string) => ({ id, now: 1 })

describe('alert list operations', () => {
  it('adds, marks fired, re-arms and removes', () => {
    let alerts = addAlert([], 'tse:2330', { kind: 'price-above', price: 2300 }, at('a'))
    expect(alerts).toEqual([
      {
        id: 'a',
        instrumentId: 'tse:2330',
        condition: { kind: 'price-above', price: 2300 },
        createdAt: 1,
        firedAt: null,
      },
    ])
    alerts = markFired(alerts, new Set(['a']), 99)
    expect(alerts[0]!.firedAt).toBe(99)
    // Marking again keeps the first firing time.
    expect(markFired(alerts, new Set(['a']), 200)[0]!.firedAt).toBe(99)
    alerts = rearmAlert(alerts, 'a')
    expect(alerts[0]!.firedAt).toBeNull()
    expect(removeAlert(alerts, 'a')).toEqual([])
    // Undo puts it back once, at its old position.
    const restored = restoreAlert(restoreAlert([], alerts[0]!, 0), alerts[0]!, 0)
    expect(restored).toEqual(alerts)
  })

  it('rejects invalid thresholds, duplicates of an armed alert and more than the limit', () => {
    expect(() => addAlert([], 'tse:2330', { kind: 'price-above', price: 0 }, at('a'))).toThrow(
      AlertError,
    )
    const one = addAlert([], 'tse:2330', { kind: 'limit-up' }, at('a'))
    expect(() => addAlert(one, 'tse:2330', { kind: 'limit-up' }, at('b'))).toThrow(
      '已經有相同的提醒',
    )
    // A fired duplicate does not block a new one.
    expect(
      addAlert(markFired(one, new Set(['a']), 5), 'tse:2330', { kind: 'limit-up' }, at('b')),
    ).toHaveLength(2)
    let full: ReturnType<typeof addAlert> = []
    for (let i = 0; i < MAX_ALERTS; i++) {
      full = addAlert(full, 'tse:2330', { kind: 'price-above', price: i + 1 }, at(`x${i}`))
    }
    expect(() => addAlert(full, 'tse:2330', { kind: 'limit-down' }, at('y'))).toThrow(
      `最多 ${MAX_ALERTS} 個提醒`,
    )
  })
})

describe('describeCondition', () => {
  const format = {
    price: (v: number) => v.toLocaleString('en-US'),
    percent: (r: number) => `${(r * 100).toFixed(1)}%`,
  }

  it('reads naturally for each kind', () => {
    expect(describeCondition({ kind: 'price-above', price: 2300 }, format)).toBe('價格 ≥ 2,300')
    expect(describeCondition({ kind: 'change-below', ratio: -0.03 }, format)).toBe('漲跌幅 ≤ -3.0%')
    expect(describeCondition({ kind: 'limit-up-opened' }, format)).toBe('漲停打開')
  })
})
