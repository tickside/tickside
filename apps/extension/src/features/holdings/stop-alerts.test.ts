import { describe, expect, it } from 'vitest'

import { AlertError, type Alert, type AlertDraft } from '@/domain/alerts'
import type { InstrumentId } from '@tickside/core/domain/instrument'

import {
  addStops,
  holdingAlertsOf,
  percentFrom,
  stopDrafts,
  stopKindOf,
  stopsMessage,
  stopsUnavailableLabel,
  stopsUnavailableReason,
  thresholdOf,
  thresholdText,
} from './stop-alerts'

const ID = 'tse:2330' as InstrumentId

describe('stopDrafts', () => {
  it('makes one alert per filled field, gains above and losses below zero', () => {
    const drafts = stopDrafts(ID, '20', '10')!
    expect(drafts.map((d) => d.kind)).toEqual(['gain', 'loss'])
    expect(drafts[0]!.draft.conditions).toEqual([
      { metric: 'holding-return', op: 'gte', value: 0.2 },
    ])
    expect(drafts[1]!.draft.conditions).toEqual([
      { metric: 'holding-return', op: 'lte', value: -0.1 },
    ])
    expect(drafts[0]!.draft.target).toEqual({ kind: 'instruments', ids: [ID] })
    expect(drafts[0]!.draft.repeat).toBe('once')
  })

  it('leaves out an empty field', () => {
    const drafts = stopDrafts(ID, '', '8')!
    expect(drafts.map((d) => d.draft.conditions[0]!.op)).toEqual(['lte'])
  })

  it('makes nothing while a field is not a percent, or both are empty', () => {
    expect(stopDrafts(ID, '', '')).toBeNull()
    expect(stopDrafts(ID, '20', 'abc')).toBeNull()
    expect(stopDrafts(ID, '-5', '')).toBeNull()
    expect(percentFrom(' 7.5 ')).toBe(7.5)
  })

  it('takes no loss of 100 % or more (the price would be 0 or under), but a gain over 100 %', () => {
    expect(stopDrafts(ID, '', '100')).toBeNull()
    expect(stopDrafts(ID, '', '150')).toBeNull()
    expect(stopDrafts(ID, '', '99.5')).not.toBeNull()
    expect(stopDrafts(ID, '150', '')).not.toBeNull()
  })
})

describe('addStops', () => {
  const drafts = stopDrafts(ID, '20', '10')!

  it('keeps the first when the second fails, and says which is which', () => {
    const added: AlertDraft[] = []
    const result = addStops(drafts, (draft) => {
      if (added.length === 1) throw new AlertError('已經有相同的提醒')
      added.push(draft)
    })
    expect(added).toEqual([drafts[0]!.draft])
    expect(result).toEqual({
      created: ['gain'],
      failed: [{ kind: 'loss', message: '已經有相同的提醒' }],
    })
    expect(stopsMessage(result)).toBe('已建立停利提醒；停損沒有建立：已經有相同的提醒')
  })

  it('tries the second when the first fails', () => {
    let calls = 0
    const result = addStops(drafts, () => {
      calls++
      if (calls === 1) throw new AlertError('最多 50 個提醒')
    })
    expect(result.created).toEqual(['loss'])
    expect(stopsMessage(result)).toBe('已建立停損提醒；停利沒有建立：最多 50 個提醒')
  })

  it('names both when both are in', () => {
    const result = addStops(drafts, () => {})
    expect(stopsMessage(result)).toBe('已建立停利與停損提醒')
  })

  it('lets an error that is not the store’s refusal through', () => {
    expect(() =>
      addStops(drafts, () => {
        throw new TypeError('bug')
      }),
    ).toThrow(TypeError)
  })
})

describe('stopsUnavailableReason', () => {
  it('gives the reason the position has no figures, not that it is flat', () => {
    expect(stopsUnavailableReason('pending', true)).toContain('載入中')
    expect(stopsUnavailableReason('unavailable', true)).toContain('沒有取到')
    expect(stopsUnavailableReason('mismatch', true)).toContain('對不上')
    expect(stopsUnavailableReason('ok', false)).toBe('持有中的部位才能設停損停利。')
    expect(stopsUnavailableReason('ok', true)).toBe('')
  })

  it('has a short form for each reason, and none for a position with figures', () => {
    expect(stopsUnavailableLabel('pending')).toBe('除權息資料載入中')
    expect(stopsUnavailableLabel('unavailable')).toBe('除權息資料沒有取到')
    expect(stopsUnavailableLabel('mismatch')).toBe('交易紀錄對不上')
    expect(stopsUnavailableLabel('ok')).toBe('')
    expect(stopsUnavailableLabel(null)).toBe('')
  })
})

describe('thresholdText', () => {
  it('signs the return and drops trailing zeros', () => {
    expect(thresholdText(0.2)).toBe('+20%')
    expect(thresholdText(-0.1)).toBe('−10%')
    expect(thresholdText(-0.125)).toBe('−12.5%')
    // Floating point: 0.07 × 100 is 7.000000000000001.
    expect(thresholdText(0.07)).toBe('+7%')
    expect(thresholdText(0.1234)).toBe('+12.34%')
    expect(thresholdText(0)).toBe('0%')
  })

  it('keeps the sign of a recovery stop, which is a ≥ on a negative return', () => {
    expect(thresholdText(-0.05)).toBe('−5%')
  })
})

const alert = (id: string, metric: string, ids: InstrumentId[], value?: number): Alert => ({
  id,
  target: { kind: 'instruments', ids },
  conditions: [{ metric, op: 'gte', value }],
  repeat: 'once',
  cooldownMinutes: 10,
  enabled: true,
  muted: [],
  fired: {},
  createdAt: 0,
})

describe('holdingAlertsOf', () => {
  it('lists the holding alerts on this instrument only', () => {
    const alerts = [
      alert('a', 'holding-return', ['tse:2330'], 0.2),
      alert('b', 'price', ['tse:2330']),
      alert('c', 'holding-return', ['tse:2317']),
    ]
    expect(holdingAlertsOf(alerts, ID).map((a) => a.id)).toEqual(['a'])
    expect(thresholdOf(alerts[0]!)).toBe(0.2)
    expect(thresholdOf(alerts[1]!)).toBeNull()
  })
})

describe('stopKindOf', () => {
  it('goes by the comparison, not the sign of the threshold', () => {
    const recovery = alert('a', 'holding-return', [ID], -0.05)
    expect(stopKindOf(recovery)).toBe('gain')
    const loss: Alert = {
      ...recovery,
      conditions: [{ metric: 'holding-return', op: 'lte', value: -0.1 }],
    }
    expect(stopKindOf(loss)).toBe('loss')
    // A loss alert edited to a positive threshold (give back gains below +5 %) is still a 停損.
    const trailing: Alert = {
      ...recovery,
      conditions: [{ metric: 'holding-return', op: 'lte', value: 0.05 }],
    }
    expect(stopKindOf(trailing)).toBe('loss')
    expect(stopKindOf(alert('b', 'price', [ID], 600))).toBeNull()
  })
})
