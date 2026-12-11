import { afterEach, describe, expect, it, vi } from 'vitest'

import type * as RateLimiter from '../data/http/rate-limiter'

import volumes2330 from '../../tests/fixtures/yahoo/price-by-volumes-2330.json'
import { fetchTradeSnapshots, fetchVolumeProfiles } from './trade-detail'

vi.mock('../data/http/rate-limiter', async (importOriginal) => {
  const original = await importOriginal<typeof RateLimiter>()
  return {
    ...original,
    createRateLimiter: () => original.createRateLimiter({ limit: 1000, windowMs: 1000 }),
  }
})

afterEach(() => vi.unstubAllGlobals())

const T0 = Date.parse('2026-12-11T09:00:05+08:00')

/**
 * A fake day of `rows` snapshots 5 s apart; `grow` rows are added after every request, as during
 * the session, so offsets drift between pages.
 */
function serveDay(rows: number, grow = 0) {
  const urls: string[] = []
  let total = rows
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      urls.push(url)
      const offset = Number(/offset=(\d+)/.exec(url)?.[1] ?? 0)
      const newest = total - 1 - offset
      const page = []
      for (let i = newest; i > newest - 30 && i >= 0; i--) {
        page.push({
          time: new Date(T0 + i * 5000).toISOString(),
          price: '100',
          change: '0',
          volumeK: String(i + 1),
        })
      }
      const body = {
        priceByTimes: page,
        pagination: {
          resultsTotal: total,
          nextOffset: offset + 30 < total ? String(offset + 30) : null,
        },
      }
      total += grow
      return new Response(JSON.stringify(body))
    }),
  )
  return urls
}

describe('fetchTradeSnapshots', () => {
  it('pages back 30 at a time and says where to continue', async () => {
    const urls = serveDay(100)
    const run = await fetchTradeSnapshots('tse:2330', { count: 60 })
    expect(urls).toHaveLength(2)
    expect(run.snapshots).toHaveLength(60)
    expect(run.snapshots[0]!.volume).toBe(100)
    expect(run.snapshots[59]!.volume).toBe(41)
    expect(run).toMatchObject({ total: 100, next: 60 })
  })

  it('stops at the first row of the day', async () => {
    const urls = serveDay(40)
    const run = await fetchTradeSnapshots('tse:2330', { count: 90, offset: 30 })
    expect(urls).toHaveLength(1)
    expect(run.snapshots.map((s) => s.volume)).toEqual(Array.from({ length: 10 }, (_, i) => 10 - i))
    expect(run.next).toBeNull()
  })

  it('merges the repeats when rows arrive between pages, leaving no gap', async () => {
    serveDay(100, 2)
    const run = await fetchTradeSnapshots('tse:2330', { count: 90 })
    const volumes = run.snapshots.map((s) => s.volume)
    expect(new Set(volumes).size).toBe(volumes.length)
    // Consecutive: newest 100 down without a hole.
    expect(volumes).toEqual(Array.from({ length: volumes.length }, (_, i) => 100 - i))
    expect(volumes.length).toBeLessThan(90)
    expect(volumes.length).toBeGreaterThanOrEqual(86)
  })
})

describe('fetchVolumeProfiles', () => {
  it('keeps the day when the quarter fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.includes('quarter')
          ? new Response('nope', { status: 503 })
          : new Response(JSON.stringify(volumes2330)),
      ),
    )
    const result = await fetchVolumeProfiles('tse:2330')
    expect(result.day).toMatchObject({ ok: true, value: { period: 'day' } })
    expect(result.quarter).toEqual({ ok: false, reason: '[yahoo] http: HTTP 503' })
  })
})
