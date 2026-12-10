import { describe, expect, it } from 'vitest'

import type { AttentionNotice, Disposition } from '../domain/trading-notices'
import { tradingFlagsOn } from './trading-flags'

const notice = (id: AttentionNotice['id'], announced: string): AttentionNotice => ({
  id,
  announced,
  reason: '最近六個營業日累積收盤價漲幅達39.34%',
})

const disposition = (
  id: Disposition['id'],
  announced: string,
  from: string,
  to: string,
): Disposition => ({
  id,
  announced,
  from,
  to,
  measure: '第一次處置',
  reason: '連續三次',
  matchEveryMinutes: 2,
})

describe('tradingFlagsOn: attention', () => {
  // Wednesday 12/09 announced; the period is 12/09 through Thursday 12/10.
  const notices = { attention: [notice('tse:2455', '2026-12-09')], dispositions: [] }

  it('flags the day announced and the next trading day, not the day after', () => {
    expect(tradingFlagsOn(notices, '2026-12-09').get('tse:2455')?.attention).toHaveLength(1)
    expect(tradingFlagsOn(notices, '2026-12-10').get('tse:2455')?.attention).toHaveLength(1)
    expect(tradingFlagsOn(notices, '2026-12-11').has('tse:2455')).toBe(false)
  })

  it('carries a Friday announcement over the weekend to Monday', () => {
    const friday = { attention: [notice('otc:3529', '2026-12-04')], dispositions: [] }
    for (const day of ['2026-12-05', '2026-12-06', '2026-12-07']) {
      expect(tradingFlagsOn(friday, day).has('otc:3529')).toBe(true)
    }
    expect(tradingFlagsOn(friday, '2026-12-08').has('otc:3529')).toBe(false)
  })

  it('skips holidays when finding the next trading day', () => {
    const holidays = new Set(['2026-12-10'])
    expect(tradingFlagsOn(notices, '2026-12-11', holidays).has('tse:2455')).toBe(true)
  })

  it('lists two consecutive announcements newest first', () => {
    const both = {
      attention: [notice('tse:2455', '2026-12-09'), notice('tse:2455', '2026-12-10')],
      dispositions: [],
    }
    const flags = tradingFlagsOn(both, '2026-12-10').get('tse:2455')!
    expect(flags.attention.map((n) => n.announced)).toEqual(['2026-12-10', '2026-12-09'])
  })
})

describe('tradingFlagsOn: disposition', () => {
  it('is active from its first through its last day, and gone after', () => {
    const list = {
      attention: [],
      dispositions: [disposition('tse:2313', '2026-12-03', '2026-12-04', '2026-12-10')],
    }
    expect(tradingFlagsOn(list, '2026-12-04').get('tse:2313')?.disposition?.state).toBe('active')
    expect(tradingFlagsOn(list, '2026-12-10').get('tse:2313')?.disposition?.state).toBe('active')
    expect(tradingFlagsOn(list, '2026-12-11').has('tse:2313')).toBe(false)
  })

  it('is upcoming between the announcement and its first day', () => {
    const list = {
      attention: [],
      dispositions: [disposition('otc:5490', '2026-12-09', '2026-12-10', '2026-12-18')],
    }
    expect(tradingFlagsOn(list, '2026-12-09').get('otc:5490')?.disposition).toMatchObject({
      state: 'upcoming',
      from: '2026-12-10',
    })
  })

  it('prefers the one in force over a later one, then the latest announced', () => {
    // 騰雲二 on 12/10: 12/04's runs to 12/11, 12/09's 再次處置 starts on 12/10.
    const list = {
      attention: [],
      dispositions: [
        disposition('otc:68702', '2026-12-04', '2026-12-07', '2026-12-11'),
        disposition('otc:68702', '2026-12-09', '2026-12-10', '2026-12-16'),
      ],
    }
    expect(tradingFlagsOn(list, '2026-12-10').get('otc:68702')?.disposition?.announced).toBe(
      '2026-12-09',
    )
    expect(tradingFlagsOn(list, '2026-12-09').get('otc:68702')?.disposition).toMatchObject({
      announced: '2026-12-04',
      state: 'active',
    })
  })

  it('keeps attention and disposition side by side', () => {
    const list = {
      attention: [notice('tse:6272', '2026-12-09')],
      dispositions: [disposition('tse:6272', '2026-12-07', '2026-12-08', '2026-12-14')],
    }
    const flags = tradingFlagsOn(list, '2026-12-10').get('tse:6272')!
    expect(flags.attention).toHaveLength(1)
    expect(flags.disposition?.state).toBe('active')
  })
})
