import { describe, expect, it } from 'vitest'

import { summarizeVolumeProfile } from '@tickside/core/compute/trade-detail'
import type { VolumeProfile } from '@tickside/core/domain/trade-detail'

import {
  aroundNote,
  formatShare,
  ladderLine,
  limitOf,
  otherDay,
  profileRows,
  sessionMark,
  snapshotRows,
  type PriceContext,
} from './trade-detail-format'

const at = (iso: string) => Date.parse(iso)
const ABOVE_500: VolumeProfile = {
  period: 'day',
  date: '2026-12-11',
  bins: [
    { from: 2030, to: 2030, volume: 141 },
    { from: 2025, to: 2025, volume: 1848 },
  ],
  support: null,
  resistance: null,
}
const QUOTE: PriceContext = {
  price: 2010,
  prevClose: 2110,
  limitUp: 2320,
  limitDown: 1900,
  time: Date.parse('2026-12-11T10:32:50+08:00'),
}

describe('limitOf', () => {
  it('marks a price at either limit from the quote, not from the row', () => {
    expect(limitOf(2320, QUOTE)).toBe('up')
    expect(limitOf(1900, QUOTE)).toBe('down')
    expect(limitOf(2315, QUOTE)).toBeNull()
    expect(limitOf(2320, undefined)).toBeNull()
  })
})

describe('snapshotRows', () => {
  const rows = snapshotRows(
    [
      { time: at('2026-12-11T02:32:45Z'), price: 2000, change: -110, volume: 1 },
      { time: at('2026-12-11T02:32:40Z'), price: 2320, change: 210, volume: 1234 },
      { time: at('2026-12-11T02:32:35Z'), price: 2110, change: 0, volume: 5 },
    ],
    'tse:2330',
    QUOTE,
  )

  it('writes Taipei time, the signed change and lots', () => {
    expect(rows.map((r) => [r.time, r.price, r.change, r.volume])).toEqual([
      ['10:32:45', '2,000', '−110', '1'],
      ['10:32:40', '2,320', '+210', '1,234'],
      ['10:32:35', '2,110', '0', '5'],
    ])
  })

  it('colours by the change against the reference and marks the limit price', () => {
    expect(rows.map((r) => r.priceTone)).toEqual(['text-down', 'text-up', 'text-flat'])
    expect(rows.map((r) => r.limit)).toEqual([null, 'up', null])
  })

  it('hedges the auction rows in the hover and keeps the clock on screen', () => {
    const [open] = snapshotRows(
      [{ time: at('2026-12-11T01:00:05Z'), price: 2000, change: -110, volume: 4258 }],
      'tse:2330',
      QUOTE,
    )
    expect(open?.time).toBe('09:00:05')
    expect(open?.timeHint).toContain('可能')
    expect(sessionMark(at('2026-12-11T01:00:10Z'))).toBeNull()
    expect(sessionMark(at('2026-12-11T05:30:00Z'))).toBe('收盤')
  })
})

describe('otherDay', () => {
  const now = new Date('2026-12-11T00:45:00Z') // 08:45 Taipei, before the open
  it('dates rows from an earlier Taipei day and leaves today’s alone', () => {
    expect(otherDay(at('2026-12-10T05:30:00Z'), now)).toBe('12/10')
    expect(otherDay(at('2026-12-10T16:30:00Z'), now)).toBeNull() // 00:30 on 12/11 in Taipei
    expect(otherDay(undefined, now)).toBeNull()
  })
})

describe('profileRows', () => {
  const day: VolumeProfile = {
    period: 'day',
    date: '2026-12-11',
    bins: [
      { from: 2110, to: 2110, volume: 100 },
      { from: 2010, to: 2010, volume: 400 },
      { from: 1900, to: 1900, volume: 500 },
    ],
    support: null,
    resistance: null,
  }

  it('colours each price by its direction, marks the last trade and the limit, scales to the peak', () => {
    const rows = profileRows(day, 'tse:2330', QUOTE)
    expect(rows.map((r) => r.tone)).toEqual(['text-flat', 'text-down', 'text-down'])
    expect(rows.map((r) => r.bar)).toEqual(['bg-border-strong', 'bg-volume-down', 'bg-volume-down'])
    expect(rows.map((r) => r.current)).toEqual([false, true, false])
    expect(rows.map((r) => r.limit)).toEqual([null, null, 'down'])
    expect(rows.map((r) => r.width)).toEqual(['20%', '80%', '100%'])
    expect(rows.map((r) => r.share)).toEqual(['10%', '40%', '50%'])
  })

  it('leaves the quarter’s ranges uncoloured and marks the range holding the price', () => {
    const quarter: VolumeProfile = {
      period: 'quarter',
      date: '2026-12-11',
      bins: [
        { from: 2095, to: 2155, volume: 280_278 },
        { from: 2035, to: 2090, volume: 65_726 },
        { from: 1970, to: 2030, volume: 155_934 },
      ],
      support: 1990,
      resistance: 2150,
    }
    const rows = profileRows(quarter, 'tse:2330', QUOTE)
    expect(rows.map((r) => r.label)).toEqual(['2,095–2,155', '2,035–2,090', '1,970–2,030'])
    expect(rows.every((r) => r.tone === '' && r.bar === 'bg-border-strong' && !r.limit)).toBe(true)
    expect(rows.map((r) => r.current)).toEqual([false, false, true])
  })

  it('switches a whole column to 萬 once any bin reaches a million lots', () => {
    const big: VolumeProfile = {
      ...day,
      bins: [
        { from: 50, to: 50, volume: 1_234_567 },
        { from: 49.95, to: 49.95, volume: 8_000 },
      ],
    }
    expect(profileRows(big, 'tse:0050').map((r) => r.volume)).toEqual(['123.5萬', '0.8萬'])
  })

  it('summarises the volume above and below the last trade', () => {
    expect(aroundNote(summarizeVolumeProfile(day, 2010))).toBe(
      '高於現價 100 張（10%） · 低於 500 張（50%）',
    )
    expect(aroundNote(summarizeVolumeProfile(day, null))).toBeNull()
  })
})

describe('one decimal count per column', () => {
  it('writes every price and change of a column across the 500 tick boundary with one decimal', () => {
    const rows = snapshotRows(
      [
        { time: at('2026-12-11T02:44:25Z'), price: 501, change: -48, volume: 1 },
        { time: at('2026-12-11T02:42:25Z'), price: 499.5, change: -49.5, volume: 1 },
      ],
      'otc:6488',
      { price: 500, prevClose: 549, limitUp: 603, limitDown: 495, time: QUOTE.time },
    )
    expect(rows.map((r) => [r.price, r.change])).toEqual([
      ['501.0', '−48.0'],
      ['499.5', '−49.5'],
    ])
    const ladder: VolumeProfile = {
      period: 'day',
      date: '2026-12-11',
      bins: [
        { from: 504, to: 504, volume: 162 },
        { from: 499, to: 499, volume: 118 },
      ],
      support: null,
      resistance: null,
    }
    expect(profileRows(ladder, 'otc:6488').map((r) => r.label)).toEqual(['504.0', '499.0'])
  })

  it('keeps whole numbers when the whole column is above 500', () => {
    expect(profileRows({ ...ABOVE_500 }, 'tse:2330').map((r) => r.label)).toEqual([
      '2,030',
      '2,025',
    ])
  })
})

describe('formatShare', () => {
  it('rounds from 10% up and keeps a decimal below, never showing a sliver as 0', () => {
    expect([0.36, 0.071, 0.0004, 0].map(formatShare)).toEqual(['36%', '7.1%', '<0.1%', '0%'])
    // 1,848 of 18,543 lots: 9.97% rounds up into the whole-percent range.
    expect([0.0997, 0.0994].map(formatShare)).toEqual(['10%', '9.9%'])
  })
})

describe("another day's rows against today's quote", () => {
  // Before the open: yesterday's ladder, but the quote already carries today's reference (105)
  // and limits (115.5 / 94.5). Yesterday's 91 must not read as today's limit down.
  const today: PriceContext = {
    price: 105,
    prevClose: 105,
    limitUp: 115.5,
    limitDown: 94.5,
    time: Date.parse('2026-12-14T08:45:00+08:00'),
  }
  const yesterday: VolumeProfile = {
    period: 'day',
    date: '2026-12-11',
    bins: [
      { from: 106, to: 106, volume: 10 },
      { from: 91, to: 91, volume: 20 },
    ],
    support: null,
    resistance: null,
  }

  it('leaves the ladder uncoloured and unmarked, but still finds the price', () => {
    const rows = profileRows(yesterday, 'tse:1234', today)
    expect(rows.map((r) => [r.tone, r.bar, r.limit])).toEqual([
      ['text-flat', 'bg-border-strong', null],
      ['text-flat', 'bg-border-strong', null],
    ])
    expect(profileRows(yesterday, 'tse:1234', { ...today, price: 106 })[0]!.current).toBe(true)
  })

  it("keeps a snapshot's own colour but marks no limit", () => {
    const [row] = snapshotRows(
      [{ time: Date.parse('2026-12-11T13:30:00+08:00'), price: 91, change: -9, volume: 3 }],
      'tse:1234',
      today,
    )
    expect(row).toMatchObject({ priceTone: 'text-down', limit: null })
  })
})

describe('ladderLine', () => {
  const day = [2030, 2020, 2015, 2005].map((price) => ({ from: price, to: price }))
  const quarter = [
    { from: 2100, to: 2150 },
    { from: 2000, to: 2095 },
    // A gap: nothing traded between 1,960 and 1,995.
    { from: 1900, to: 1955 },
  ]

  it('goes through the row that holds the price', () => {
    expect(ladderLine(day, 2015)).toEqual({ row: 2, at: 'middle' })
    expect(ladderLine(quarter, 2150)).toEqual({ row: 0, at: 'middle' })
    expect(ladderLine(quarter, 2000)).toEqual({ row: 1, at: 'middle' })
  })

  it('sits on the edge between the rows around a price no row holds', () => {
    // 2,010 is under 2,015 and over 2,005: the top edge of the 2,005 row.
    expect(ladderLine(day, 2010)).toEqual({ row: 3, at: 'top' })
    expect(ladderLine(quarter, 1990)).toEqual({ row: 2, at: 'top' })
  })

  it('marks a price beyond every row, so it is not read as just past the end row', () => {
    expect(ladderLine(day, 2100)).toEqual({ row: 0, at: 'top', beyond: 'above' })
    expect(ladderLine(day, 1990)).toEqual({ row: 3, at: 'bottom', beyond: 'below' })
    expect(ladderLine(quarter, 2160)).toEqual({ row: 0, at: 'top', beyond: 'above' })
  })

  it('has no line without rows or a price', () => {
    expect(ladderLine([], 2010)).toBeNull()
    expect(ladderLine(day, null)).toBeNull()
  })
})
