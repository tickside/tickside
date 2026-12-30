import { describe, expect, it } from 'vitest'

import { postCloseDue, previousTaiwanTradingDate, publicationStatus } from './publication'

const at = (iso: string) => new Date(`${iso}+08:00`)
const ms = (iso: string) => at(iso).getTime()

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

const known = (latest: string, given: string, asked = given) => ({
  latest,
  at: ms(given),
  asked: ms(asked),
})

const waiting = (asked: string) => known('2026-12-08', '2026-12-09T08:00:00', asked)
const due = (answer: ReturnType<typeof known>, now: string, holidays?: Set<string>) =>
  postCloseDue('institutional', answer, at(now), holidays)

describe('postCloseDue', () => {
  it('leaves a final day alone until the next one may be out', () => {
    // Tuesday's, asked for on Wednesday morning.
    const final = known('2026-12-08', '2026-12-09T08:00:00')
    expect(due(final, '2026-12-09T13:00:00')).toBe(false)
    expect(due(final, '2026-12-09T16:29:00')).toBe(false)
    expect(due(final, '2026-12-09T16:30:00')).toBe(true)
  })

  it('asks every 5 minutes while the day may come out, every 30 once it is late', () => {
    expect(due(waiting('2026-12-09T16:40:00'), '2026-12-09T16:44:00')).toBe(false)
    expect(due(waiting('2026-12-09T16:40:00'), '2026-12-09T16:45:00')).toBe(true)
    expect(due(waiting('2026-12-09T17:40:00'), '2026-12-09T17:50:00')).toBe(false)
    expect(due(waiting('2026-12-09T17:40:00'), '2026-12-09T18:10:00')).toBe(true)
    // Still missing the next morning.
    expect(due(waiting('2026-12-09T23:00:00'), '2026-12-10T09:00:00')).toBe(true)
  })

  it('asks again for the day it has until the corrections of the night are in', () => {
    const evening = known('2026-12-09', '2026-12-09T17:00:00')
    expect(due(evening, '2026-12-09T17:29:00')).toBe(false)
    expect(due(evening, '2026-12-09T17:30:00')).toBe(true)
    // After the correction of 23:25–23:30, but the night is not over.
    expect(due(known('2026-12-09', '2026-12-09T23:40:00'), '2026-12-10T08:00:00')).toBe(true)
    expect(due(known('2026-12-09', '2026-12-10T05:59:00'), '2026-12-10T08:00:00')).toBe(true)
    expect(due(known('2026-12-09', '2026-12-10T06:00:00'), '2026-12-10T08:00:00')).toBe(false)
  })

  it('does not take being asked for being answered', () => {
    // Asked at 07:00, but the answer was the day before's and the evening's was kept.
    const kept = known('2026-12-09', '2026-12-09T20:00:00', '2026-12-10T07:00:00')
    expect(due(kept, '2026-12-10T07:29:00')).toBe(false)
    expect(due(kept, '2026-12-10T07:30:00')).toBe(true)
  })

  it('expects nothing over a weekend or a holiday', () => {
    const friday = known('2026-12-04', '2026-12-05T10:00:00')
    expect(due(friday, '2026-12-06T18:00:00')).toBe(false)
    expect(due(friday, '2026-12-07T16:00:00')).toBe(false)
    expect(due(friday, '2026-12-07T17:00:00')).toBe(true)
    const eve = known('2026-12-24', '2026-12-25T08:00:00')
    expect(due(eve, '2026-12-25T18:00:00', new Set(['2026-12-25']))).toBe(false)
  })

  it('asks for one never measured from the close on, at its own pace', () => {
    const structure = (answer: ReturnType<typeof known>, now: string) =>
      postCloseDue('optionsStructure', answer, at(now))
    const final = known('2026-12-08', '2026-12-09T08:00:00')
    expect(structure(final, '2026-12-09T13:44:00')).toBe(false)
    expect(structure(final, '2026-12-09T13:45:00')).toBe(true)
    const asked = known('2026-12-08', '2026-12-09T08:00:00', '2026-12-09T13:45:00')
    expect(structure(asked, '2026-12-09T14:44:00')).toBe(false)
    expect(structure(asked, '2026-12-09T14:45:00')).toBe(true)
  })

  it('asks for the market’s margin and day trades from the close on', () => {
    const final = known('2026-12-08', '2026-12-09T08:00:00')
    const asked = known('2026-12-08', '2026-12-09T08:00:00', '2026-12-09T14:00:00')
    const wanted = (dataset: 'marketMargin' | 'marketDayTrades', now: string, of = final) =>
      postCloseDue(dataset, of, at(now))
    for (const dataset of ['marketMargin', 'marketDayTrades'] as const) {
      expect(wanted(dataset, '2026-12-09T13:29:00')).toBe(false)
      expect(wanted(dataset, '2026-12-09T13:30:00')).toBe(true)
    }
    expect(wanted('marketMargin', '2026-12-09T14:30:00', asked)).toBe(true)
    expect(wanted('marketDayTrades', '2026-12-09T14:59:00', asked)).toBe(false)
    expect(wanted('marketDayTrades', '2026-12-09T15:00:00', asked)).toBe(true)
  })

  it('goes by when each dataset comes out', () => {
    const final = known('2026-12-08', '2026-12-09T08:00:00')
    const daily = ['institutional', 'brokers', 'margin'] as const
    const wanted = (now: string) => daily.filter((name) => postCloseDue(name, final, at(now)))
    expect(wanted('2026-12-09T16:45:00')).toEqual(['institutional'])
    expect(wanted('2026-12-09T17:15:00')).toEqual(['institutional', 'brokers'])
    expect(wanted('2026-12-09T21:00:00')).toEqual(['institutional', 'brokers', 'margin'])
  })
})
