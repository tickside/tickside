import { describe, expect, it } from 'vitest'

import {
  bracketLabel,
  datedIn,
  formatChangeStreak,
  formatPercentile,
  formatPointChange,
  formatRatio,
  formatRemaining,
  formatSignedRatio,
  formatSignedCount,
  formatSignedYi,
  formatStreak,
  formatYi,
  inWan,
  postCloseNote,
  shortDate,
  slashDate,
} from './chips-format'

const taipei = (iso: string) => new Date(`${iso}+08:00`)

describe('chips formatting', () => {
  it('signs lots with U+2212 and groups thousands', () => {
    expect(formatSignedCount(6848)).toBe('+6,848')
    expect(formatSignedCount(-337)).toBe('−337')
    expect(formatSignedCount(0)).toBe('0')
    expect(formatSignedCount(null)).toBe('—')
  })

  it('switches a whole column to 萬 once one value reaches a million', () => {
    const column = [-984_515, -1_336_909, 200]
    expect(inWan(column)).toBe(true)
    expect(column.map((v) => formatSignedCount(v, true))).toEqual(['−98.5萬', '−133.7萬', '+0.0萬'])
    expect(inWan([-984_515, null, 5])).toBe(false)
    expect(formatSignedCount(-984_515)).toBe('−984,515')
  })

  it('shows NT$ in 億元 with one decimal (BFI82U 12/4: 外資 −412.2 億)', () => {
    expect(formatSignedYi(-41_218_359_239)).toBe('−412.2')
    expect(formatSignedYi(7_405_251_221)).toBe('+74.1')
    expect(formatYi(326_602_340_193)).toBe('3,266.0')
  })

  it('shows ratios as percentages and their changes as signed points', () => {
    expect(formatRatio(0.579)).toBe('57.90%')
    expect(formatRatio(null)).toBe('—')
    expect(formatPointChange(0.0002)).toBe('+0.02')
    expect(formatPointChange(0.6754 - 0.6756)).toBe('−0.02')
    expect(formatPointChange(0)).toBe('0.00')
  })

  it('names the direction of a streak', () => {
    expect(formatStreak(3)).toBe('連買 3')
    expect(formatStreak(-2)).toBe('連賣 2')
    expect(formatStreak(0)).toBe('—')
  })

  it('signs ratios like the other figures, without signing a value that rounds to zero', () => {
    // 2330 on 12/4: top-15 net −2,206 of 26,667 lots (Yahoo tradeVolumeRate 0.0827).
    expect(formatSignedRatio(-2206 / 26667)).toBe('−8.27%')
    expect(formatSignedRatio(0.0827)).toBe('+8.27%')
    expect(formatSignedRatio(-0.00004)).toBe('0.00%')
    expect(formatSignedRatio(null)).toBe('—')
  })

  it('shows a percentile rank as a whole percent', () => {
    expect(formatPercentile(0.0833)).toBe('8%')
    expect(formatPercentile(0)).toBe('0%')
    expect(formatPercentile(1)).toBe('100%')
    expect(formatPercentile(null)).toBe('—')
  })

  it('names whether a position grew or shrank', () => {
    expect(formatChangeStreak(3)).toBe('連增 3')
    expect(formatChangeStreak(-2)).toBe('連減 2')
    expect(formatChangeStreak(0)).toBe('—')
  })

  it('shortens dates without leading zeros', () => {
    expect(shortDate('2026-12-04')).toBe('12/4')
    expect(shortDate('2026-01-15')).toBe('1/15')
    // With the year, still without leading zeros: a source's start reads 2004/4/7.
    expect(slashDate('2004-04-07')).toBe('2004/4/7')
    expect(slashDate('2001-12-24')).toBe('2001/12/24')
  })
})

describe('postCloseNote', () => {
  it('during Monday’s session shows Friday’s date and when today’s data is due', () => {
    expect(postCloseNote('institutional', '2026-12-04', taipei('2026-12-07T12:43:00'))).toEqual({
      date: '12/4',
      note: '今日 18:00 後公布',
      late: false,
    })
  })

  it('flags a source that missed its schedule', () => {
    expect(postCloseNote('institutional', '2026-12-04', taipei('2026-12-07T19:00:00'))).toEqual({
      date: '12/4',
      note: '12/7 尚未公布',
      late: true,
    })
  })

  it('adds nothing once the expected day is in, or on a weekend', () => {
    expect(postCloseNote('margin', '2026-12-07', taipei('2026-12-07T23:00:00')).note).toBeNull()
    expect(postCloseNote('margin', '2026-12-04', taipei('2026-12-06T10:00:00')).note).toBeNull()
  })

  it('treats a holiday as no trading day', () => {
    const holidays = new Set(['2026-12-07'])
    expect(
      postCloseNote('institutional', '2026-12-04', taipei('2026-12-07T19:00:00'), holidays).note,
    ).toBeNull()
  })
})

describe('holder levels and week labels', () => {
  it('names TDCC levels by their lots, from under one lot to over a thousand', () => {
    expect(bracketLabel(1)).toBe('未滿 1 張')
    expect(bracketLabel(2)).toBe('1–5 張')
    expect(bracketLabel(12)).toBe('400–600 張')
    expect(bracketLabel(15)).toBe('1,000 張以上')
  })

  it('writes the year only outside the current one', () => {
    expect(datedIn('2026-12-04', '2026')).toBe('12/4')
    expect(datedIn('2025-12-05', '2026')).toBe('2025/12/5')
  })
})

describe('formatRemaining', () => {
  it('rounds the wait up so it is never promised shorter than it is', () => {
    expect(formatRemaining(0)).toBe('幾秒')
    expect(formatRemaining(4.9)).toBe('幾秒')
    expect(formatRemaining(5)).toBe('約 5 秒')
    expect(formatRemaining(11)).toBe('約 15 秒')
    expect(formatRemaining(55)).toBe('約 55 秒')
    expect(formatRemaining(56)).toBe('約 1 分鐘')
    expect(formatRemaining(60)).toBe('約 1 分鐘')
    expect(formatRemaining(61)).toBe('約 2 分鐘')
  })
})
