import { readFileSync } from 'node:fs'

import { afterEach, describe, expect, it, vi } from 'vitest'

import type * as RateLimiter from '../data/http/rate-limiter'

import taiex from '../../tests/fixtures/yahoo/chart-d-taiex-1214.json'
import { cmoneyMemberIds, fetchDatedCmoneyGroups } from './cmoney-groups'

vi.mock('../data/http/rate-limiter', async (importOriginal) => {
  const original = await importOriginal<typeof RateLimiter>()
  return {
    ...original,
    createRateLimiter: () => original.createRateLimiter({ limit: 1000, windowMs: 1000 }),
  }
})

afterEach(() => vi.unstubAllGlobals())

// TAIEX's daily bars recorded 2026-12-14 at 18:0x; the CMoney page is synthetic, its figures
// implying that day's close (cmoney/groups.test.ts).
const page = readFileSync(
  new URL('../../tests/fixtures/cmoney/concept-page-state.html', import.meta.url),
  'utf8',
)

function stub(chart: () => Promise<Response>) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url.includes('cmoney.tw')) return Promise.resolve(new Response(page))
      if (url.includes('ApacLibraCharts')) return chart()
      throw new Error(`unexpected ${url}`)
    }),
  )
}

describe('fetchDatedCmoneyGroups', () => {
  it('dates the figures by the TAIEX move they imply', async () => {
    stub(() => Promise.resolve(new Response(JSON.stringify(taiex))))
    const { groups, date } = await fetchDatedCmoneyGroups()
    expect(groups).toHaveLength(9)
    // +0.58% was 12/14's close; 12/11 was -5.31%.
    expect(date).toBe('2026-12-14')
  })

  it('never dates the figures to a session that has not closed', async () => {
    stub(() => Promise.resolve(new Response(JSON.stringify(taiex))))
    // 12/14 at 11:00, the bar still moving: even a match with its live change is not the date.
    const { date } = await fetchDatedCmoneyGroups(undefined, new Date('2026-12-14T11:00:00+08:00'))
    expect(date).toBeNull()
    const after = await fetchDatedCmoneyGroups(undefined, new Date('2026-12-14T13:30:00+08:00'))
    expect(after.date).toBe('2026-12-14')
  })

  it('still gives the groups when the TAIEX bars fail, undated', async () => {
    stub(() => Promise.resolve(new Response('busy', { status: 503 })))
    const { groups, date } = await fetchDatedCmoneyGroups()
    expect(groups).toHaveLength(9)
    expect(date).toBeNull()
  })

  it('leaves the date out when the bars do not reach that session', async () => {
    // As if the page had been read with only the bars up to 12/11.
    const [chart] = taiex
    const cut = chart!.chart.timestamp.length - 1
    const older = [
      {
        ...chart,
        chart: {
          ...chart!.chart,
          timestamp: chart!.chart.timestamp.slice(0, cut),
          indicators: {
            quote: chart!.chart.indicators.quote.map((q) =>
              Object.fromEntries(
                Object.entries(q).map(([k, v]) => [k, Array.isArray(v) ? v.slice(0, cut) : v]),
              ),
            ),
          },
        },
      },
    ]
    stub(() => Promise.resolve(new Response(JSON.stringify(older))))
    expect((await fetchDatedCmoneyGroups()).date).toBeNull()
  })
})

describe('cmoneyMemberIds', () => {
  it('places each code in its market through the directory, and keeps the unknown apart', () => {
    const directory = [
      { id: 'tse:3037' as const, code: '3037', name: '欣興' },
      { id: 'otc:8046' as const, code: '8046', name: '南電' },
      { id: 'tse:t00' as const, code: 't00', name: '加權指數' },
      // Only listed and OTC entries count, even with a colliding display code.
      { id: 'us:AAPL' as const, code: '3189', name: 'Apple' },
    ]
    expect(cmoneyMemberIds(['3037', '8046', '3189'], directory)).toEqual({
      ids: ['tse:3037', 'otc:8046'],
      unknown: ['3189'],
    })
  })
})
