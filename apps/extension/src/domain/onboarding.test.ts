import { describe, expect, it } from 'vitest'

import {
  canOfferHint,
  countToday,
  markHintSeen,
  NEW_ONBOARDING,
  recordVisit,
  TOUR_STEPS,
  tourStepFrom,
} from './onboarding'

describe('onboarding rules', () => {
  it('offers no hint during the tour, and each hint only once after it', () => {
    expect(canOfferHint(NEW_ONBOARDING, 'pin')).toBe(false)
    const done = { ...NEW_ONBOARDING, tourDone: true }
    expect(canOfferHint(done, 'pin')).toBe(true)
    const seen = markHintSeen(done, 'pin')
    expect(canOfferHint(seen, 'pin')).toBe(false)
    expect(canOfferHint(seen, 'side-panel')).toBe(true)
    expect(markHintSeen(seen, 'pin')).toBe(seen)
  })

  it('resumes the tour at the saved stop and ends after the last', () => {
    expect(tourStepFrom(0)).toBe(0)
    expect(tourStepFrom(2)).toBe(2)
    expect(tourStepFrom(TOUR_STEPS.length - 1)).toBe(TOUR_STEPS.length - 1)
    expect(tourStepFrom(TOUR_STEPS.length)).toBeNull()
    expect(tourStepFrom(-3)).toBe(0)
  })

  it('counts occurrences per day and starts over on a new day', () => {
    const first = countToday(null, '2026-12-18')
    const second = countToday(first, '2026-12-18')
    expect(second).toEqual({ day: '2026-12-18', count: 2 })
    expect(countToday(second, '2026-12-19')).toEqual({ day: '2026-12-19', count: 1 })
  })

  it('counts visits per instrument and forgets the least recently opened beyond the cap', () => {
    let visits = recordVisit(null, 'tse:2330', 2)
    visits = recordVisit(visits, 'tse:2317', 2)
    visits = recordVisit(visits, 'tse:2330', 2)
    expect(visits).toEqual({ 'tse:2317': 1, 'tse:2330': 2 })
    // 2317 was opened longest ago, so it goes when a third instrument comes in.
    visits = recordVisit(visits, 'tse:2454', 2)
    expect(visits).toEqual({ 'tse:2330': 2, 'tse:2454': 1 })
  })
})
