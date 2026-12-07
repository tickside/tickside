import { describe, expect, it } from 'vitest'

import {
  activeMembers,
  addAlert,
  AlertError,
  alertFromV1,
  isSpent,
  MAX_ALERTS,
  MAX_TARGETS,
  rearmAlert,
  recordFirings,
  removeAlert,
  restoreAlert,
  setAlertEnabled,
  setInstrumentMuted,
  targetMembers,
  updateAlert,
  type AlertDraft,
} from './alerts'
import type { InstrumentId } from '@tickside/core/domain/instrument'

const at = (id: string) => ({ id, now: 1 })
const draft = (ids: InstrumentId[], value = 2300, extra: Partial<AlertDraft> = {}): AlertDraft => ({
  target: { kind: 'instruments', ids },
  conditions: [{ metric: 'price', op: 'gte', value }],
  repeat: 'once',
  cooldownMinutes: 10,
  ...extra,
})
const groups = [{ id: 'g1', name: '半導體', items: ['tse:2330', 'tse:2454'] as InstrumentId[] }]

describe('alert list operations', () => {
  it('adds, records firings per instrument, re-arms and removes', () => {
    let alerts = addAlert([], draft(['tse:2330', 'tse:2317']), at('a'))
    expect(alerts[0]).toMatchObject({ id: 'a', enabled: true, fired: {}, muted: [], createdAt: 1 })

    alerts = recordFirings(alerts, [{ alertId: 'a', instrumentId: 'tse:2330' }], 99)
    expect(alerts[0]!.fired).toEqual({ 'tse:2330': 99 })
    // `once`: the fired instrument is no longer checked, the other one still is.
    expect(activeMembers(alerts[0]!, [])).toEqual(['tse:2317'])
    expect(isSpent(alerts[0]!, ['tse:2330', 'tse:2317'])).toBe(false)

    alerts = recordFirings(alerts, [{ alertId: 'a', instrumentId: 'tse:2317' }], 120)
    expect(isSpent(alerts[0]!, ['tse:2330', 'tse:2317'])).toBe(true)
    expect(activeMembers(alerts[0]!, [])).toEqual([])

    // Re-arming one instrument brings back only that one.
    expect(activeMembers(rearmAlert(alerts, 'a', 'tse:2317')[0]!, [])).toEqual(['tse:2317'])
    alerts = rearmAlert(alerts, 'a')
    expect(alerts[0]!.fired).toEqual({})

    expect(removeAlert(alerts, 'a')).toEqual([])
    // Undo puts it back once, at its old position.
    expect(restoreAlert(restoreAlert([], alerts[0]!, 0), alerts[0]!, 0)).toEqual(alerts)
  })

  it('editing starts over: re-enabled and nothing fired', () => {
    let alerts = addAlert([], draft(['tse:2330']), at('a'))
    alerts = recordFirings(
      setAlertEnabled(alerts, 'a', false),
      [{ alertId: 'a', instrumentId: 'tse:2330' }],
      5,
    )
    alerts = updateAlert(alerts, 'a', draft(['tse:2330'], 2400))
    expect(alerts[0]).toMatchObject({ enabled: true, fired: {} })
    expect(alerts[0]!.conditions[0]!.value).toBe(2400)
  })

  it('rejects empty targets and conditions, bad numbers, duplicates and too many', () => {
    expect(() => addAlert([], draft([]), at('a'))).toThrow(AlertError)
    expect(() => addAlert([], { ...draft(['tse:2330']), conditions: [] }, at('a'))).toThrow(
      '至少要有一個條件',
    )
    expect(() => addAlert([], draft(['tse:2330'], Number.NaN), at('a'))).toThrow(AlertError)
    const tooMany = Array.from(
      { length: MAX_TARGETS + 1 },
      (_, i): InstrumentId => `tse:${1000 + i}`,
    )
    expect(() => addAlert([], draft(tooMany), at('a'))).toThrow(`最多 ${MAX_TARGETS} 檔商品`)
    expect(() =>
      addAlert([], draft(['tse:2330'], 1, { repeat: 'rearm', cooldownMinutes: 0 }), at('a')),
    ).toThrow(AlertError)

    const one = addAlert([], draft(['tse:2330', 'tse:2317']), at('a'))
    // Same targets in another order, same conditions and repeat: a duplicate.
    expect(() => addAlert(one, draft(['tse:2317', 'tse:2330']), at('b'))).toThrow(
      '已經有相同的提醒',
    )
    // A paused duplicate does not block a new one.
    expect(
      addAlert(setAlertEnabled(one, 'a', false), draft(['tse:2330', 'tse:2317']), at('b')),
    ).toHaveLength(2)

    let full: ReturnType<typeof addAlert> = []
    for (let i = 0; i < MAX_ALERTS; i++)
      full = addAlert(full, draft(['tse:2330'], i + 1), at(`x${i}`))
    expect(() => addAlert(full, draft(['tse:2330'], 0.5), at('y'))).toThrow(
      `最多 ${MAX_ALERTS} 個提醒`,
    )
  })
})

describe('targets', () => {
  it('follows the group and skips muted members', () => {
    let alerts = addAlert([], { ...draft([]), target: { kind: 'group', groupId: 'g1' } }, at('a'))
    expect(targetMembers(alerts[0]!, groups)).toEqual(['tse:2330', 'tse:2454'])
    alerts = setInstrumentMuted(alerts, 'a', 'tse:2454', true)
    expect(activeMembers(alerts[0]!, groups)).toEqual(['tse:2330'])
    // A muted member does not keep a `once` alert from being spent.
    alerts = recordFirings(alerts, [{ alertId: 'a', instrumentId: 'tse:2330' }], 1)
    expect(isSpent(alerts[0]!, ['tse:2330', 'tse:2454'])).toBe(true)
    expect(activeMembers(setInstrumentMuted(alerts, 'a', 'tse:2454', false)[0]!, groups)).toEqual([
      'tse:2454',
    ])
  })

  it('stops checking when its group is deleted, and when paused', () => {
    const [alert] = addAlert(
      [],
      { ...draft([]), target: { kind: 'group', groupId: 'gone' } },
      at('a'),
    )
    expect(targetMembers(alert!, groups)).toBeNull()
    expect(activeMembers(alert!, groups)).toEqual([])
    const paused = setAlertEnabled(addAlert([], draft(['tse:2330']), at('b')), 'b', false)
    expect(activeMembers(paused[0]!, groups)).toEqual([])
  })

  it('keeps checking fired instruments for repeating alerts', () => {
    const alerts = recordFirings(
      addAlert([], draft(['tse:2330'], 1, { repeat: 'daily' }), at('a')),
      [{ alertId: 'a', instrumentId: 'tse:2330' }],
      5,
    )
    expect(activeMembers(alerts[0]!, [])).toEqual(['tse:2330'])
    expect(isSpent(alerts[0]!, ['tse:2330'])).toBe(false)
  })
})

const v1 = (
  condition: Parameters<typeof alertFromV1>[0]['condition'],
  firedAt: number | null = null,
) => alertFromV1({ id: 'a', instrumentId: 'tse:2330', condition, createdAt: 3, firedAt })

describe('alertFromV1', () => {
  it('maps every v1 condition and keeps the fired state', () => {
    expect(v1({ kind: 'price-above', price: 2300 })).toEqual({
      id: 'a',
      target: { kind: 'instruments', ids: ['tse:2330'] },
      conditions: [{ metric: 'price', op: 'gte', value: 2300 }],
      repeat: 'once',
      cooldownMinutes: 10,
      enabled: true,
      muted: [],
      fired: {},
      createdAt: 3,
    })
    expect(v1({ kind: 'change-below', ratio: -0.03 }, 9).conditions).toEqual([
      { metric: 'change', op: 'lte', value: -0.03 },
    ])
    expect(v1({ kind: 'change-below', ratio: -0.03 }, 9).fired).toEqual({ 'tse:2330': 9 })
    expect(v1({ kind: 'limit-up-opened' }).conditions).toEqual([
      { metric: 'limit-up-opened', op: 'true' },
    ])
  })
})
