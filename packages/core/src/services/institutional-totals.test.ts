import { afterEach, describe, expect, it, vi } from 'vitest'

import { createRateLimiter } from '../data/http/rate-limiter'
import type * as TpexClient from '../data/sources/tpex/client'

import published from '../../tests/fixtures/tpex/insti-summary-20261204.json'
import unpublished from '../../tests/fixtures/tpex/insti-summary-unpublished.json'
import week from '../../tests/fixtures/tpex/insti-summary-week-20261130.json'
import {
  fetchInstitutionalHistory,
  fetchInstitutionalReport,
  fetchLatestInstitutionalTotals,
  isFinalReport,
  isSettledPeriod,
} from './institutional-totals'

// These tests are about which periods are asked for; TPEx's real budget (four requests per ten
// seconds) would only make them slow.
vi.mock('../data/sources/tpex/client', async (importOriginal) => ({
  ...(await importOriginal<typeof TpexClient>()),
  tpexLimiter: createRateLimiter({ limit: 1000, windowMs: 1 }),
}))

afterEach(() => vi.unstubAllGlobals())

describe('fetchLatestInstitutionalTotals', () => {
  it("falls back to the previous trading day while today's totals are not out", async () => {
    const urls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        urls.push(url)
        return Promise.resolve(
          new Response(JSON.stringify(url.includes('date=') ? published : unpublished)),
        )
      }),
    )
    // Monday 12/07 at 10:00: TPEx has nothing for today yet, so Friday 12/04 is asked for.
    const totals = await fetchLatestInstitutionalTotals('tpex', {
      now: new Date('2026-12-07T10:00:00+08:00'),
    })
    expect(totals?.date).toBe('2026-12-04')
    expect(totals?.total.net).toBe(-11_091_206_853)
    expect(urls).toHaveLength(2)
    expect(urls[0]).not.toContain('date=')
    expect(urls[1]).toContain('date=2026/12/04')
  })

  it('asks once when today is out', async () => {
    const urls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        urls.push(url)
        return Promise.resolve(new Response(JSON.stringify(published)))
      }),
    )
    expect((await fetchLatestInstitutionalTotals('tpex'))?.date).toBe('2026-12-04')
    expect(urls).toHaveLength(1)
  })
})

describe('fetchInstitutionalHistory', () => {
  it('asks for one report per period, newest first, and hands back where to continue', async () => {
    const urls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        urls.push(url)
        return Promise.resolve(new Response(JSON.stringify(published)))
      }),
    )
    const page = await fetchInstitutionalHistory('tpex', 'd', {
      latest: '2026-12-07',
      count: 3,
      holidays: new Set(),
    })
    expect(urls.map((url) => /date=([\d/]+)/.exec(url)?.[1])).toEqual([
      '2026/12/07',
      '2026/12/04',
      '2026/12/03',
    ])
    expect(page.reports).toHaveLength(3)
    expect(page.next).toBe('2026-12-02')
  })

  it('leaves out periods the exchange has nothing for and ends at the source start', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify(unpublished)))),
    )
    // TPEx starts 2018-01-15 (a Monday): the page cannot go further back.
    const page = await fetchInstitutionalHistory('tpex', 'd', { latest: '2018-01-16', count: 5 })
    expect(page.reports).toEqual([])
    expect(page.next).toBeNull()
  })

  it('pages weeks by their first trading day and drops an answer for another week', async () => {
    const urls: string[] = []
    // The exchange answers every week with 11/30–12/04, as it does for a week not yet out.
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        urls.push(url)
        return Promise.resolve(new Response(JSON.stringify(week)))
      }),
    )
    const page = await fetchInstitutionalHistory('tpex', 'w', {
      latest: '2026-12-07',
      count: 3,
      holidays: new Set(['2026-11-23']),
      // 12/07's week still running: once it has ended, its later weekdays are asked too.
      now: new Date('2026-12-08T12:00:00+08:00'),
    })
    expect(urls.every((url) => url.includes('type=Weekly'))).toBe(true)
    // 11/24's week has ended, so after the wrong answer its later weekdays are asked too.
    expect(urls.map((url) => /date=([\d/]+)/.exec(url)?.[1])).toEqual([
      '2026/12/07',
      '2026/11/30',
      '2026/11/24',
      '2026/11/25',
      '2026/11/26',
      '2026/11/27',
    ])
    // Only the week the answer is really for; no duplicate rows to be summed twice.
    expect(page.reports).toHaveLength(1)
    expect(page.reports[0]).toMatchObject({ period: 'w', from: '2026-11-30', to: '2026-12-04' })
    expect(page.next).toBe('2026-11-16')
  })
})

const zero = { buy: 0, sell: 0, net: 0 }
const flows = {
  foreign: zero,
  foreignDealer: null,
  trust: zero,
  dealer: zero,
  dealerSelf: null,
  dealerHedge: null,
  total: zero,
}

describe('isFinalReport', () => {
  const now = new Date('2026-12-07T17:00:00+08:00')

  it('takes a past day as final, and today as still open', () => {
    expect(isFinalReport({ date: '2026-12-04', ...flows }, { now })).toBe(true)
    expect(isFinalReport({ date: '2026-12-07', ...flows }, { now })).toBe(false)
  })

  it('takes an ended month as final only once its figures reach the last trading day', () => {
    const november = { period: 'm' as const, from: '2026-11-01', ...flows }
    // TWSE's month lags the daily report: read early, November could end at 11/27.
    expect(isFinalReport({ ...november, to: '2026-11-27' }, { now })).toBe(false)
    expect(isFinalReport({ ...november, to: '2026-11-30' }, { now })).toBe(true)
    const december = { period: 'm' as const, from: '2026-12-01', to: '2026-12-07', ...flows }
    expect(isFinalReport(december, { now })).toBe(false)
  })

  it('accepts a week ending before a holiday Friday when the calendar says so', () => {
    const shortWeek = { period: 'w' as const, from: '2026-11-30', to: '2026-12-03', ...flows }
    expect(isFinalReport(shortWeek, { now })).toBe(false)
    expect(isFinalReport(shortWeek, { now, holidays: new Set(['2026-12-04']) })).toBe(true)
  })

  it('takes a period ended over a week ago as final even without the calendar', () => {
    // 2010 has no calendar (TWSE publishes holidays from 2021); 2010-02-12 was a closed Friday.
    const closedFriday = { period: 'w' as const, from: '2010-02-08', to: '2010-02-11', ...flows }
    expect(isFinalReport(closedFriday, { now })).toBe(true)
  })
})

describe('fetchInstitutionalReport for a week', () => {
  it('asks the later weekdays of an ended week whose anchor turned out closed', async () => {
    const urls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        urls.push(url)
        const body = url.includes('2026/11/30') ? unpublished : week
        return Promise.resolve(new Response(JSON.stringify(body)))
      }),
    )
    const report = await fetchInstitutionalReport(
      'tpex',
      'w',
      '2026-11-30',
      undefined,
      new Date('2026-12-10T12:00:00+08:00'),
    )
    expect(report).toMatchObject({ from: '2026-11-30', to: '2026-12-04' })
    expect(urls.map((url) => /date=([\d/]+)/.exec(url)?.[1])).toEqual(['2026/11/30', '2026/12/01'])
  })

  it('does not ask again for the current week, which may simply not be out', async () => {
    const urls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        urls.push(url)
        return Promise.resolve(new Response(JSON.stringify(unpublished)))
      }),
    )
    const now = new Date('2026-12-03T12:00:00+08:00')
    expect(await fetchInstitutionalReport('tpex', 'w', '2026-11-30', undefined, now)).toBeNull()
    expect(urls).toHaveLength(1)
  })
})

describe('isSettledPeriod', () => {
  it('settles a period a week after it ends, whatever came back for it', () => {
    const now = new Date('2026-12-07T09:00:00+08:00')
    // A day: 11/30 + 7 = 12/07, not before today yet; 11/27 is.
    expect(isSettledPeriod('d', '2026-11-30', now)).toBe(false)
    expect(isSettledPeriod('d', '2026-11-27', now)).toBe(true)
    // The week of 11/23 ends Sunday 11/29: settled from 12/07 on.
    expect(isSettledPeriod('w', '2026-11-23', now)).toBe(true)
    expect(isSettledPeriod('m', '2026-11-01', now)).toBe(false)
  })
})
