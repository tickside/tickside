import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import {
  decodeDownload,
  normalizeFuturesInstitutionalCsv,
  normalizeOptionsDailyCsv,
  normalizeOptionsInstitutionalCsv,
  normalizePutCallCsv,
} from './downloads'

// Raw Big5 bytes as TAIFEX sent them (2026-12-07), and its error page for a range it refuses.
const fixture = (name: string) =>
  new Uint8Array(
    readFileSync(new URL(`../../../../tests/fixtures/taifex/${name}`, import.meta.url)),
  )

describe('decodeDownload', () => {
  it('decodes Big5 CSV', () => {
    expect(decodeDownload(fixture('fut-contracts-txf.csv'))).toMatch(/^日期,商品名稱,身份別/)
  })

  it("turns TAIFEX's 200 error page into an error naming the alert", () => {
    expect(() => decodeDownload(fixture('fut-contracts-too-old.html'))).toThrow('DateTime error')
  })
})

describe('normalizeFuturesInstitutionalCsv (TXF 11/24–12/07)', () => {
  const days = normalizeFuturesInstitutionalCsv(decodeDownload(fixture('fut-contracts-txf.csv')))

  it('returns one entry per trading day, oldest first', () => {
    expect(days[0]?.date).toBe('2026-11-24')
    expect(days.at(-1)?.date).toBe('2026-12-07')
    expect(days.every((d, i) => i === 0 || d.date > days[i - 1]!.date)).toBe(true)
  })

  it('matches the OpenAPI figures for 12/04 and converts thousands to NT$', () => {
    const dec4 = days.find((d) => d.date === '2026-12-04')!
    // OpenAPI 12/04: foreign net open interest −103,586 lots (data-sources §6.1).
    expect(dec4.foreign).toMatchObject({ openLong: 7311, openShort: 110_897, openNet: -103_586 })
    expect(dec4.contract).toBe('臺股期貨')
    const dec7 = days.at(-1)!
    expect(dec7.foreign).toEqual({
      tradedNet: 6631,
      openLong: 9745,
      openShort: 106_723,
      openNet: -96_978,
      openNetValue: -754_747_540_000,
    })
  })

  it('drops a day whose open interest is not out yet (all zero)', () => {
    const text = decodeDownload(fixture('fut-contracts-txf.csv'))
    const early = text.replaceAll(
      /^(2026\/12\/07,[^,]+,[^,]+(?:,[^,]+){6}),[^,]+,[^,]+,[^,]+,[^,]+,[^,]+,[^,\r\n]+/gm,
      '$1,0,0,0,0,0,0',
    )
    const result = normalizeFuturesInstitutionalCsv(early)
    expect(result.at(-1)?.date).toBe('2026-12-04')
  })
})

describe('normalizeOptionsInstitutionalCsv (TXO 11/24–12/07)', () => {
  it('splits calls and puts per group', () => {
    const days = normalizeOptionsInstitutionalCsv(decodeDownload(fixture('calls-puts-txo.csv')))
    const dec3 = days.find((d) => d.date === '2026-12-03')!
    // The CSV's 12/03 CALL rows: foreign buyers 35,899, sellers 22,509, net 13,390.
    expect(dec3.call.foreign).toMatchObject({
      openLong: 35_899,
      openShort: 22_509,
      openNet: 13_390,
    })
    expect(dec3.call.trust.openNet).toBe(-27_831)
    expect(dec3.put.foreign.openNet).toEqual(expect.any(Number))
  })
})

describe('normalizeOptionsDailyCsv (TXO 12/04, three expiries, regular session)', () => {
  const daily = normalizeOptionsDailyCsv(decodeDownload(fixture('opt-daily-txo-20261204.csv')))!

  it('reads every series with its expiry date', () => {
    expect(daily.date).toBe('2026-12-04')
    expect(new Set(daily.series.map((s) => s.expiry))).toEqual(
      new Set(['202612F1', '202612W2', '202612']),
    )
    const monthly = daily.series.find((s) => s.expiry === '202612')!
    expect(monthly.expiryDate).toBe('2026-12-16')
  })

  const total = (expiry: string, right: 'call' | 'put') =>
    daily.series
      .filter((s) => s.expiry === expiry && s.right === right)
      .reduce((sum, s) => sum + s.openInterest, 0)

  it('totals open interest as TAIFEX reports it', () => {
    // Matches the large-trader report's 202612 total and chips-frontier §3.1.
    expect(total('202612', 'call')).toBe(35_584)
    expect(total('202612F1', 'call')).toBe(92_962)
    expect(total('202612F1', 'put')).toBe(68_500)
  })

  it('treats a day whose open interest is all zero as not out yet', () => {
    const text = decodeDownload(fixture('opt-daily-txo-20261204.csv'))
    const [header, ...rows] = text.split('\r\n')
    const zeroed = rows.map((row) => {
      const cells = row.split(',')
      if (cells[11] !== undefined && cells[11].trim() !== '-') cells[11] = '0'
      return cells.join(',')
    })
    expect(normalizeOptionsDailyCsv([header, ...zeroed].join('\r\n'))).toBeNull()
  })

  it('returns null for a day with no series', () => {
    expect(
      normalizeOptionsDailyCsv(
        decodeDownload(fixture('opt-daily-txo-20261204.csv')).split('\n')[0]!,
      ),
    ).toBeNull()
  })
})

describe('normalizePutCallCsv (dlPcRatioDown 11/09–12/07)', () => {
  const days = normalizePutCallCsv(decodeDownload(fixture('pc-ratio-20261109-20261207.csv')))

  it('turns the percent columns into ratios, oldest first', () => {
    expect(days[0]?.date).toBe('2026-11-09')
    expect(days.at(-1)?.date).toBe('2026-12-07')
    // 12/04 matches the OpenAPI PutCallRatio of the same day (put-call-ratio.json).
    expect(days.find((d) => d.date === '2026-12-04')).toEqual({
      date: '2026-12-04',
      putVolume: 410_297,
      callVolume: 414_267,
      volumeRatio: 0.9904,
      putOpenInterest: 48_919,
      callOpenInterest: 84_482,
      openInterestRatio: 0.579,
    })
  })

  it('names the refusal when the span is too long', () => {
    expect(() => decodeDownload(fixture('pc-ratio-too-long.html'))).toThrow('download refused')
  })
})
