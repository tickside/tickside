import { afterEach, describe, expect, it, vi } from 'vitest'

import fixture from '../../../../tests/fixtures/mis/all-etf.json'
import { setSkippedRowObserver, type SkippedRow } from '../../http/skipped-rows'
import { fetchMisEtfNav, misEtfNavSchema, normalizeEtfNav } from './etf-nav'

describe('normalizeEtfNav (all_etf.txt, recorded 2026-12-08 16:46 Taipei)', () => {
  const navs = normalizeEtfNav(misEtfNavSchema.parse(fixture))

  it('lists every ETF with an estimate: 374 rows, 2 not yet valued (`未結出`)', () => {
    expect(navs.size).toBe(372)
    expect(navs.has('00423A')).toBe(false)
  })

  it('reads issuers that write plain numbers (Yuanta 0050)', () => {
    expect(navs.get('0050')).toEqual({
      estimatedNav: 91.23,
      price: 91.3,
      premium: 0.0008,
      prevNav: 91.31,
      units: 26_618_500_000,
      unitsChange: 21_000_000,
      time: Date.parse('2026-12-08T13:30:45+08:00'),
    })
  })

  it('reads comma-grouped strings (Fubon 006208) and discounts (Cathay 00736)', () => {
    expect(navs.get('006208')).toMatchObject({
      estimatedNav: 205.27,
      price: 205.8,
      units: 1_969_040_000,
      unitsChange: 1_000_000,
    })
    expect(navs.get('00736')!.premium).toBeCloseTo(-0.0141, 10)
  })

  it("matches the issuer's premium to price over estimated NAV", () => {
    for (const code of ['0050', '00878', '00830', '00679B']) {
      const nav = navs.get(code)!
      expect(nav.premium!).toBeCloseTo(nav.price! / nav.estimatedNav - 1, 3)
    }
  })
})

describe('fetchMisEtfNav', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('matches ids on either market by code and leaves out what the file lacks', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(fixture)))
    vi.stubGlobal('fetch', fetchMock)
    const result = await fetchMisEtfNav(['tse:0050', 'otc:00679B', 'tse:2330'])
    expect(Object.keys(result)).toEqual(['tse:0050', 'otc:00679B'])
    expect(result['otc:00679B']).toMatchObject({ estimatedNav: 26.3391 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('makes no request for no ids', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', fetchMock)
    expect(await fetchMisEtfNav([])).toEqual({})
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('a row it cannot read (ADR 0022)', () => {
  afterEach(() => setSkippedRowObserver(null))
  const clean = normalizeEtfNav(misEtfNavSchema.parse(fixture))
  const [group, ...groups] = fixture.a1

  it('leaves out that one ETF and reports it, keeping the other ~370', () => {
    const seen: SkippedRow[] = []
    setSkippedRowObserver((row) => seen.push(row))
    const [row, ...rows] = group!.msgArray!
    const broken = { a1: [{ ...group, msgArray: [row, { ...row, a: 50 }, ...rows] }, ...groups] }
    expect(normalizeEtfNav(misEtfNavSchema.parse(broken))).toEqual(clean)
    expect(seen).toEqual([{ source: 'mis', list: 'all_etf', reason: expect.stringContaining('a') }])
  })

  it("leaves out one issuer's group that is not a group any more, keeping the other issuers", () => {
    const seen: SkippedRow[] = []
    setSkippedRowObserver((row) => seen.push(row))
    const broken = { a1: [group, { ...group, msgArray: 'none' }, ...groups] }
    expect(normalizeEtfNav(misEtfNavSchema.parse(broken))).toEqual(clean)
    expect(seen).toEqual([
      { source: 'mis', list: 'all_etf/issuer', reason: expect.stringContaining('msgArray') },
    ])
  })
})
