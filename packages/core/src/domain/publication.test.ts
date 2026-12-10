import { describe, expect, it } from 'vitest'

import { previousTaiwanTradingDate, publicationStatus } from './publication'

const at = (iso: string) => new Date(`${iso}+08:00`)

describe('previousTaiwanTradingDate', () => {
  it('skips weekends and holidays', () => {
    expect(previousTaiwanTradingDate('2026-12-07')).toBe('2026-12-04') // Monday → Friday
    expect(previousTaiwanTradingDate('2026-12-28', new Set(['2026-12-25']))).toBe('2026-12-24')
  })
})

describe('publicationStatus', () => {
  it("expects the previous trading day during the session and says today's is pending", () => {
    const status = publicationStatus('institutional', '2026-12-04', at('2026-12-07T12:30:00'))
    expect(status).toEqual({
      latest: '2026-12-04',
      expected: '2026-12-04',
      upToDate: true,
      pending: { date: '2026-12-07', dueBy: '17:30' },
    })
  })

  it("flags a source that still lacks today's data after it is due", () => {
    const status = publicationStatus('margin', '2026-12-04', at('2026-12-07T22:45:00'))
    expect(status).toMatchObject({ expected: '2026-12-07', upToDate: false, pending: null })
  })

  it('gives a slow margin publication until 22:30 before calling it late', () => {
    // 0050's margin data came at 21:45 on 2026-12-09, 2330's at 21:15.
    const status = publicationStatus('margin', '2026-12-04', at('2026-12-07T22:15:00'))
    expect(status).toMatchObject({
      expected: '2026-12-04',
      upToDate: true,
      pending: { date: '2026-12-07', dueBy: '22:30' },
    })
  })

  it('is satisfied when the data is out earlier than the schedule assumes', () => {
    const status = publicationStatus('institutional', '2026-12-07', at('2026-12-07T16:10:00'))
    expect(status).toMatchObject({ upToDate: true, pending: null })
  })

  it('expects nothing new on a holiday or weekend', () => {
    const saturday = publicationStatus('institutional', '2026-12-04', at('2026-12-05T20:00:00'))
    expect(saturday).toMatchObject({ expected: '2026-12-04', upToDate: true, pending: null })
    const holiday = publicationStatus(
      'margin',
      '2026-12-24',
      at('2026-12-25T23:00:00'),
      new Set(['2026-12-25']),
    )
    expect(holiday).toMatchObject({ expected: '2026-12-24', upToDate: true })
  })
})
