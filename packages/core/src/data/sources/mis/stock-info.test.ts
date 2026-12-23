import { afterEach, describe, expect, it, vi } from 'vitest'

import limitUpFixture from '../../../../tests/fixtures/mis/stock-info-limit-up.json'
import fixture from '../../../../tests/fixtures/mis/stock-info.json'
import { SourceError } from '../../http/errors'
import { setSkippedRowObserver, type SkippedRow } from '../../http/skipped-rows'
import { fetchMisQuotes, normalizeStockInfo, stockInfoResponseSchema } from './stock-info'

describe('normalizeStockInfo (recorded response 2026-12-03, after close)', () => {
  const quotes = normalizeStockInfo(stockInfoResponseSchema.parse(fixture))

  it('maps every row to a canonical id', () => {
    expect(Object.keys(quotes).toSorted()).toEqual(['otc:6488', 'otc:o00', 'tse:2330', 'tse:t00'])
  })

  it('parses prices and five-level depth for a stock', () => {
    const tsmc = quotes['tse:2330']!
    expect(tsmc).toMatchObject({ name: '台積電', price: 2315, prevClose: 2310, limitUp: 2540 })
    expect(tsmc.bids).toHaveLength(5)
    expect(tsmc.bids[0]).toEqual({ price: 2315, size: 401 })
    expect(tsmc.asks[0]).toEqual({ price: 2320, size: 736 })
    expect(tsmc.time).toBe(1796279400000)
  })

  it('handles indices, which carry no depth', () => {
    const taiex = quotes['tse:t00']!
    expect(taiex.price).toBeCloseTo(42043.09)
    expect(taiex.bids).toEqual([])
  })
})

describe('normalizeStockInfo (recorded response 2026-12-07 11:04, stocks at limit up)', () => {
  const quotes = normalizeStockInfo(stockInfoResponseSchema.parse(limitUpFixture))

  it('keeps market orders, which MIS lists first with price 0, as a market level', () => {
    // 3051 locked at limit up: `b` = 0.0000_21.0500_…, `g` = 1668_188_…
    const locked = quotes['tse:3051']!
    expect(locked.bids.slice(0, 2)).toEqual([
      { price: 'market', size: 1668 },
      { price: 21.05, size: 188 },
    ])
    expect(locked.asks).toEqual([])
  })

  it('reads a limit-up queue without market orders as plain price levels', () => {
    expect(quotes['tse:2314']!.bids[0]).toEqual({ price: 1.91, size: 890 })
  })
})

describe('normalizeStockInfo edge cases', () => {
  const row = { ex: 'tse', ch: '2330.tw', n: '台積電', y: '100', tlong: '1' }

  it('takes the last trade from `trade.z` when `z` is "-" (normal during the continuous session)', () => {
    const [quote] = Object.values(
      normalizeStockInfo({
        rtcode: '0000',
        msgArray: [{ ...row, z: '-', pz: '-', trade: { z: '2315.0000' } }],
      }),
    )
    expect(quote?.price).toBe(2315)
  })

  it('never takes the trial price `pz` for a trade (pre-open auction, no trade yet)', () => {
    // Regression (2026-12-10): before the open `z` and `trade` are empty and `pz` holds the
    // auction's trial price; taken as the price, it fired a 跌幅 alert at 08:30 (00632R -9.40 %).
    const [quote] = Object.values(
      normalizeStockInfo({
        rtcode: '0000',
        msgArray: [{ ...row, z: '-', pz: '99.5' }],
      }),
    )
    expect(quote?.price).toBeNull()
  })

  it('reports null when there is no trade at all', () => {
    const [quote] = Object.values(
      normalizeStockInfo({ rtcode: '0000', msgArray: [{ ...row, z: '-' }] }),
    )
    expect(quote?.price).toBeNull()
  })

  it('skips rows without a previous close (suspended or unknown)', () => {
    expect(normalizeStockInfo({ rtcode: '0000', msgArray: [{ ...row, y: '-' }] })).toEqual({})
  })
})

function respond(body: unknown) {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
    async () => new Response(JSON.stringify(body)),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('fetchMisQuotes', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('raises an upstream error for MIS error envelopes', async () => {
    respond({ rtcode: '9999', rtmessage: '發生錯誤' })
    await expect(fetchMisQuotes(['tse:2330'])).rejects.toMatchObject({
      kind: 'upstream',
      source: 'mis',
    })
  })

  it('raises a schema error when the response shape drifts', async () => {
    // The list itself changed shape; one bad row is left out instead (ADR 0022, below).
    respond({ rtcode: '0000', msgArray: { ex: 'tse' } })
    const error = await fetchMisQuotes(['tse:2330']).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(SourceError)
    expect(error).toMatchObject({ kind: 'schema' })
  })

  it('requests every id in one batched call', async () => {
    const fetchMock = respond(fixture)
    await fetchMisQuotes(['tse:2330', 'otc:6488'])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining(`ex_ch=${encodeURIComponent('tse_2330.tw|otc_6488.tw')}`),
      expect.anything(),
    )
  })
})

describe('a code MIS does not know', () => {
  // Recorded 2026-12-23 for tse_9999.tw, alone and beside a real one.
  const unknown = { tv: '-', s: '-', c: '', z: '-' }
  afterEach(() => setSkippedRowObserver(null))

  it('is no quote, not a failed response, and nothing to report', () => {
    const skipped: SkippedRow[] = []
    setSkippedRowObserver((row) => skipped.push(row))
    const alone = { rtcode: '0000', msgArray: [unknown] }
    expect(normalizeStockInfo(stockInfoResponseSchema.parse(alone))).toEqual({})
    const beside = { ...fixture, msgArray: [unknown, ...fixture.msgArray] }
    expect(normalizeStockInfo(stockInfoResponseSchema.parse(beside))).toEqual(
      normalizeStockInfo(stockInfoResponseSchema.parse(fixture)),
    )
    expect(skipped).toEqual([])
  })
})

describe('a row it cannot read (ADR 0022)', () => {
  afterEach(() => setSkippedRowObserver(null))

  it('leaves out that one quote and reports it, keeping the others', () => {
    const seen: SkippedRow[] = []
    setSkippedRowObserver((row) => seen.push(row))
    const [first, ...rest] = fixture.msgArray
    const broken = { ...fixture, msgArray: [first, { ...first, ex: 5 }, ...rest] }
    expect(normalizeStockInfo(stockInfoResponseSchema.parse(broken))).toEqual(
      normalizeStockInfo(stockInfoResponseSchema.parse(fixture)),
    )
    expect(seen).toEqual([
      { source: 'mis', list: 'msgArray', reason: expect.stringContaining('ex') },
    ])
  })
})
