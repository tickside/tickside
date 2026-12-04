import { describe, expect, it } from 'vitest'

import fixture from '../../../../tests/fixtures/twse/holiday-schedule-2026.json'
import { holidayScheduleSchema, normalizeHolidaySchedule } from './holiday-schedule'

describe('normalizeHolidaySchedule (recorded 2026 schedule)', () => {
  const holidays = new Set(normalizeHolidaySchedule(holidayScheduleSchema.parse(fixture)))

  it('includes closures, settlement-only days and observed days', () => {
    expect(holidays.has('2026-01-01')).toBe(true)
    expect(holidays.has('2026-02-12')).toBe(true) // 市場無交易，僅辦理結算交割作業
    expect(holidays.has('2026-10-09')).toBe(true) // 國慶日補假
    expect(holidays.has('2026-12-25')).toBe(true)
  })

  it('excludes the first and last trading days listed around long holidays', () => {
    expect(holidays.has('2026-01-02')).toBe(false) // 國曆新年開始交易日
    expect(holidays.has('2026-02-11')).toBe(false) // 農曆春節前最後交易日
    expect(holidays.has('2026-02-23')).toBe(false) // 農曆春節後開始交易日
  })
})
