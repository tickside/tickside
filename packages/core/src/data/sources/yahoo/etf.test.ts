import { afterEach, describe, expect, it } from 'vitest'

import active from '../../../../tests/fixtures/yahoo/etf-info-00400A.json'
import gold from '../../../../tests/fixtures/yahoo/etf-info-00635U.json'
import inverse from '../../../../tests/fixtures/yahoo/etf-info-00632R.json'
import tw50 from '../../../../tests/fixtures/yahoo/etf-info-0050.json'
import bonds from '../../../../tests/fixtures/yahoo/etf-info-00679B.json'
import heldBy2330 from '../../../../tests/fixtures/yahoo/related-etfs-2330.json'
import { setSkippedRowObserver, type SkippedRow } from '../../http/skipped-rows'
import { etfInfoSchema, normalizeEtfInfo, normalizeRelatedEtfs, relatedEtfsSchema } from './etf'

// Recorded 2026-12-11 ~13:00 Taipei, during the session.
describe('normalizeEtfInfo', () => {
  const profile = normalizeEtfInfo(etfInfoSchema.parse(tw50))

  it('reads the card: fund, issuer, index, cost, size and payout frequency', () => {
    expect(profile).toMatchObject({
      fundName: '元大台灣卓越50證券投資信託基金',
      issuer: '元大證券投資信託股份有限公司',
      benchmark: '臺灣50指數',
      category: '指數型',
      inception: '2003-06-25',
      totalAssets: 2_424_570_000_000,
      totalAssetsDate: '2026-12-11',
      managementFee: 0.0032,
      distribution: 'semiannual',
      premiumDiscount: { date: '2026-12-10', ratio: 0.0021 },
    })
  })

  it('takes the total return, not the split-blind price return, and marks annualized periods', () => {
    const twoYears = profile.returns.periods.find((p) => p.period === '2y')!
    // priceReturn says −31.47% here: the 2025 1:4 split read as a loss.
    expect(twoYears).toEqual({ period: '2y', annualized: true, price: 0.3967, nav: 0.3851 })
    const oneYear = profile.returns.periods.find((p) => p.period === '1y')!
    expect(oneYear).toMatchObject({ annualized: false, price: 0.4511 })
    expect(profile.returns.asOf).toBe('2026-12-10')
    expect(profile.returns.periods.map((p) => p.period)).toEqual([
      '1w',
      '1m',
      '3m',
      '6m',
      'ytd',
      '1y',
      '2y',
      '3y',
      '5y',
      '10y',
    ])
  })

  it('keeps each holdings list with its own date: the top ten lag by a quarter', () => {
    expect(profile.topHoldings.date).toBe('2026-10-01')
    expect(profile.topHoldings.items[0]).toEqual({
      id: 'tse:2330',
      code: '2330',
      name: '台積電',
      weight: 0.5757,
    })
    expect(profile.industries.date).toBe('2026-12-05')
    expect(profile.industries.items[0]).toEqual({ name: '半導體業', weight: 0.7085 })
    expect(profile.allocation).toMatchObject({ stock: 0.9981, cash: 0.0009 })
  })

  it('leaves a foreign holding without an id, and an OTC bond ETF reads the same way', () => {
    const bond = normalizeEtfInfo(etfInfoSchema.parse(bonds))
    expect(bond.topHoldings.items[0]).toMatchObject({ id: null, code: 'US912810UK24' })
    expect(bond.allocation).toMatchObject({ bond: 0.9769, stock: 0 })
    expect(bond.distribution).toBe('quarterly')
  })

  it('has no benchmark for an active ETF, and no long returns for a new one', () => {
    const fund = normalizeEtfInfo(etfInfoSchema.parse(active))
    expect(fund.benchmark).toBeNull()
    expect(fund.category).toBe('主動型')
    expect(fund.distribution).toBe('monthly')
    expect(fund.returns.periods.some((p) => p.period === '1y')).toBe(false)
  })
})

// Recorded 2026-12-11 ~15:40: Yahoo answers null, not [], for lists it does not have.
describe('normalizeEtfInfo without holdings', () => {
  it('reads a futures ETF whose every list is null as empty, dated null', () => {
    const profile = normalizeEtfInfo(etfInfoSchema.parse(gold))
    expect(profile.topHoldings).toEqual({ date: null, items: [] })
    expect(profile.industries).toEqual({ date: null, items: [] })
    expect(profile.allocation).toBeNull()
    expect(profile.fundName).toBeTruthy()
  })

  it('keeps the lists it has beside a null top ten', () => {
    const profile = normalizeEtfInfo(etfInfoSchema.parse(inverse))
    expect(profile.topHoldings.items).toEqual([])
    expect(profile.allocation).not.toBeNull()
  })
})

describe('normalizeRelatedEtfs', () => {
  it('lists the ETFs holding a stock, heaviest first, dated in Taipei', () => {
    const holders = normalizeRelatedEtfs(relatedEtfsSchema.parse(heldBy2330))
    expect(holders).toHaveLength(70)
    expect(holders[0]).toEqual({
      etf: 'tse:0052',
      name: '富邦科技',
      weight: 0.6485,
      totalAssets: 142_905_000_000,
      date: '2026-11-30',
    })
    expect(holders.map((h) => h.weight)).toEqual(
      holders.map((h) => h.weight).toSorted((a, b) => b - a),
    )
  })
})

describe('a row it cannot read (ADR 0022)', () => {
  afterEach(() => setSkippedRowObserver(null))

  it('leaves out that one ETF holding a stock and reports it, keeping the others', () => {
    const seen: SkippedRow[] = []
    setSkippedRowObserver((row) => seen.push(row))
    const [first, ...rest] = heldBy2330
    const broken = [first, { ...first, symbol: 50 }, ...rest]
    expect(normalizeRelatedEtfs(relatedEtfsSchema.parse(broken))).toEqual(
      normalizeRelatedEtfs(relatedEtfsSchema.parse(heldBy2330)),
    )
    expect(seen).toEqual([
      { source: 'yahoo', list: 'relatedETFs', reason: expect.stringContaining('symbol') },
    ])
  })
})
