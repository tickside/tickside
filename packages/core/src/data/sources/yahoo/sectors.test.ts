import { readFileSync } from 'node:fs'

import { afterEach, describe, expect, it, vi } from 'vitest'

import type * as RateLimiter from '../../http/rate-limiter'
import { setSkippedRowObserver, type SkippedRow } from '../../http/skipped-rows'
import { SECTORS } from '../../../domain/sectors'

import conceptsOf2330 from '../../../../tests/fixtures/yahoo/category-ranks-2330.json'
import ranks from '../../../../tests/fixtures/yahoo/category-ranks-concept.json'
import cement from '../../../../tests/fixtures/yahoo/class-quotes-cement.json'
import newListings from '../../../../tests/fixtures/yahoo/class-quotes-concept-new-listings.json'
import tsmcGroup from '../../../../tests/fixtures/yahoo/class-quotes-group-tsmc.json'
import sectorQuotes from '../../../../tests/fixtures/yahoo/stock-list-sectors.json'
import {
  classQuotesSchema,
  conceptRanksSchema,
  fetchYahooConceptsOf,
  fetchYahooGroupConstituents,
  normalizeClassQuotes,
  normalizeConceptRanks,
  parseStockClassesStore,
  normalizeSectorQuotes,
  sectorQuoteSchema,
} from './sectors'

describe('normalizeSectorQuotes (all sector indices, recorded 2026-12-04 13:24 Taipei)', () => {
  const quotes = normalizeSectorQuotes(sectorQuoteSchema.parse(sectorQuotes))

  it('answers for every sector in the table, keyed by the canonical symbol', () => {
    expect(SECTORS.filter((sector) => !quotes[sector.symbol])).toEqual([])
  })

  it('reads index level, previous close and turnover', () => {
    expect(quotes['SEC.TW']).toMatchObject({
      price: 1409.15,
      prevClose: 1444.45,
      turnover: 248_036e6,
      time: Date.parse('2026-12-04T05:23:50Z'),
    })
  })
})

describe('normalizeClassQuotes (cement constituents, recorded 2026-12-04)', () => {
  const quotes = normalizeClassQuotes(classQuotesSchema.parse(cement).list)

  it('turns every listed constituent into a quote with a tse id', () => {
    expect(quotes).toHaveLength(8)
    expect(quotes.every((q) => q.id.startsWith('tse:'))).toBe(true)
    expect(quotes.find((q) => q.id === 'tse:1101')).toMatchObject({ name: '台泥' })
  })
})

vi.mock('../../http/rate-limiter', async (importOriginal) => {
  const original = await importOriginal<typeof RateLimiter>()
  return {
    ...original,
    createRateLimiter: () => original.createRateLimiter({ limit: 1000, windowMs: 1000 }),
  }
})

afterEach(() => vi.unstubAllGlobals())

const groupPage = (next: string | null) => ({
  list: tsmcGroup.list,
  pagination: { resultsTotal: 10, nextOffset: next },
})

// Recorded 2026-12-11 ~11:31 Taipei, during the session.
describe('group constituents (getClassQuotes by label and name)', () => {
  it('reads a business group across both markets', () => {
    const quotes = normalizeClassQuotes(classQuotesSchema.parse(tsmcGroup).list)
    expect(quotes.map((q) => q.id)).toEqual([
      'tse:2330',
      'otc:3374',
      'tse:3443',
      'otc:5347',
      'tse:6789',
    ])
    expect(quotes[0]).toMatchObject({ name: '台積電', prevClose: expect.any(Number) })
  })

  it('leaves out emerging-market (興櫃) members, whose .TWO symbols would read as OTC', () => {
    // 新掛牌 at 11:58: 16 members, 5 of them on Yahoo's OES exchange.
    const quotes = normalizeClassQuotes(classQuotesSchema.parse(newListings).list)
    expect(quotes).toHaveLength(11)
    expect(quotes.map((q) => q.id)).not.toContain('otc:5235')
    expect(quotes.map((q) => q.id)).toContain('otc:2249')
    expect(quotes.map((q) => q.id)).toContain('tse:6467')
  })

  it('asks with the label, the name encoded, and pages until nextOffset is null', async () => {
    const urls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        urls.push(decodeURIComponent(url.slice(url.indexOf('getClassQuotes'))))
        return new Response(JSON.stringify(groupPage(urls.length === 1 ? '30' : null)))
      }),
    )
    await fetchYahooGroupConstituents({ kind: 'conglomerate', name: '遠東/亞東' })
    expect(urls).toEqual([
      'getClassQuotes;categoryLabel=集團股;categoryName=遠東/亞東;offset=0',
      'getClassQuotes;categoryLabel=集團股;categoryName=遠東/亞東;offset=30',
    ])
  })

  it('keeps a slash in the name inside one matrix parameter', async () => {
    let raw = ''
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        raw = url
        return new Response(JSON.stringify({ list: [], pagination: { nextOffset: null } }))
      }),
    )
    expect(await fetchYahooGroupConstituents({ kind: 'concept', name: '補教/民辦教育' })).toEqual(
      [],
    )
    expect(raw).toContain('categoryName=%E8%A3%9C%E6%95%99%2F')
  })
})

describe('normalizeConceptRanks', () => {
  it("turns Yahoo's five best concepts into ratios", () => {
    const top = normalizeConceptRanks(conceptRanksSchema.parse(ranks))
    expect(top).toHaveLength(5)
    expect(top[0]).toMatchObject({
      group: { kind: 'concept', name: '雙十一' },
      changeRatio: -0.0106,
    })
    expect(top.map((g) => g.changeRatio)).toEqual([-0.0106, -0.0129, -0.0133, -0.014, -0.0158])
  })

  it('leaves a missing change as null', () => {
    expect(
      normalizeConceptRanks({ stockList: [{ categoryName: 'X', categoryRankDay: null }] }),
    ).toEqual([
      { group: { kind: 'concept', name: 'X' }, changeRatio: null, monthChangeRatio: null },
    ])
  })
})

// Recorded 2026-12-11 12:2x Taipei: 2330 is in more than five concepts (AI人工智慧, 5G not here).
describe('fetchYahooConceptsOf', () => {
  it("asks for the stock's concepts and marks five as possibly incomplete", async () => {
    let raw = ''
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        raw = url
        return new Response(JSON.stringify(conceptsOf2330))
      }),
    )
    const result = await fetchYahooConceptsOf('tse:2330')
    expect(raw).toMatch(/categoryRanks;label=%E6%A6%82%E5%BF%B5%E8%82%A1;symbol=2330\.TW$/)
    expect(result.complete).toBe(false)
    expect(result.concepts[0]).toEqual({
      group: { kind: 'concept', name: '海外掛牌' },
      changeRatio: -0.029,
      monthChangeRatio: -0.0611,
    })
  })

  it('is complete under five, and an OTC stock asks with .TWO', async () => {
    let raw = ''
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        raw = url
        return new Response(JSON.stringify({ stockList: conceptsOf2330.stockList.slice(0, 2) }))
      }),
    )
    const result = await fetchYahooConceptsOf('otc:6488')
    expect(raw).toContain('symbol=6488.TWO')
    expect(result).toMatchObject({ complete: true })
    expect(result.concepts).toHaveLength(2)
  })
})

// Synthetic excerpt matching the class page's StockClassesStore shape (without Yahoo's editorial
// group lists or news cards); `sources.live.test.ts` checks STOCK_GROUP_NAMES against the real page.
describe('parseStockClassesStore (synthetic excerpt of the class page)', () => {
  const html = readFileSync(
    new URL('../../../../tests/fixtures/yahoo/class-page-store.html', import.meta.url),
    'utf8',
  )

  it('reads each group kind in order and decodes escaped slashes', () => {
    expect(parseStockClassesStore(html)).toEqual({
      concept: ['示範概念甲', '示範概念乙/丙', '示範概念丁(IP)'],
      conglomerate: ['示範集團甲', '示範集團乙'],
      electronics: ['示範產業/甲', '示範產業乙'],
    })
  })

  it('ignores braces inside strings when finding the end of the store', () => {
    const withBraces = html.replace('示範概念甲', '示範{概念}甲')
    expect(parseStockClassesStore(withBraces).concept[0]).toBe('示範{概念}甲')
  })

  it('fails as a SourceError when the store is gone', () => {
    expect(() => parseStockClassesStore('<html></html>')).toThrow(/parse: class page/)
  })
})

describe('a row it cannot read (ADR 0022)', () => {
  afterEach(() => setSkippedRowObserver(null))

  it('leaves out that one sector index and reports it, keeping the others', () => {
    const seen: SkippedRow[] = []
    setSkippedRowObserver((row) => seen.push(row))
    const [first, ...rest] = sectorQuotes
    const broken = [first, { ...first, symbol: 1 }, ...rest]
    expect(normalizeSectorQuotes(sectorQuoteSchema.parse(broken))).toEqual(
      normalizeSectorQuotes(sectorQuoteSchema.parse(sectorQuotes)),
    )
    expect(seen).toEqual([
      { source: 'yahoo', list: 'stockList/sectors', reason: expect.stringContaining('symbol') },
    ])
  })

  it('leaves out that one concept and reports it, keeping the others', () => {
    const seen: SkippedRow[] = []
    setSkippedRowObserver((row) => seen.push(row))
    const [first, ...rest] = ranks.stockList
    const broken = { ...ranks, stockList: [first, { ...first, categoryName: 1 }, ...rest] }
    expect(normalizeConceptRanks(conceptRanksSchema.parse(broken))).toEqual(
      normalizeConceptRanks(conceptRanksSchema.parse(ranks)),
    )
    expect(seen).toEqual([
      { source: 'yahoo', list: 'categoryRanks', reason: expect.stringContaining('categoryName') },
    ])
  })

  it('leaves out that one group name on the class page and reports it', () => {
    const seen: SkippedRow[] = []
    setSkippedRowObserver((row) => seen.push(row))
    const html = readFileSync(
      new URL('../../../../tests/fixtures/yahoo/class-page-store.html', import.meta.url),
      'utf8',
    )
    const broken = html.replace(
      '"CONCEPT_STOCK":{"list":[',
      '"CONCEPT_STOCK":{"list":[{"label":"概念股","name":1},',
    )
    expect(broken).not.toBe(html)
    expect(parseStockClassesStore(broken)).toEqual(parseStockClassesStore(html))
    expect(seen).toEqual([
      {
        source: 'yahoo',
        list: 'StockClassesStore/CONCEPT_STOCK',
        reason: expect.stringContaining('name'),
      },
    ])
  })
})
