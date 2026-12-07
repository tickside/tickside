import { QueryClient } from '@tanstack/vue-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import type { InstitutionalReport } from '@tickside/core/services/institutional-totals'
import {
  institutionalTotalsSchema,
  normalizeInstitutionalSpan,
  normalizeInstitutionalTotals,
} from '@tickside/core/data/sources/twse/institutional-totals'

import old2010 from '../../../../packages/core/tests/fixtures/twse/bfi82u-20100304.json'
import old2015 from '../../../../packages/core/tests/fixtures/twse/bfi82u-20150105.json'
import month202611 from '../../../../packages/core/tests/fixtures/twse/bfi82u-month-202611.json'
import unpublished from '../../../../packages/core/tests/fixtures/twse/bfi82u-unpublished.json'
import week20261130 from '../../../../packages/core/tests/fixtures/twse/bfi82u-week-20261130.json'
import {
  loadReport,
  resetReportBuckets,
  saveReport,
} from '@/platform/user-data/institutional-reports-storage'

import {
  isCurrentPeriod,
  hasEnded,
  periodLabel,
  isUnchanging,
  reportDetail,
  reportQueryOptions,
  yearBreaks,
} from './institutional-history'

describe('hasEnded', () => {
  it('keeps the current day, week and month unsettled, so they are refetched, not stored', () => {
    const today = '2026-12-07' // a Monday
    expect(hasEnded('d', '2026-12-04', today)).toBe(true)
    expect(hasEnded('d', '2026-12-07', today)).toBe(false)
    expect(hasEnded('w', '2026-11-30', today)).toBe(true)
    expect(hasEnded('w', '2026-12-07', today)).toBe(false)
    expect(hasEnded('m', '2026-11-01', today)).toBe(true)
    expect(hasEnded('m', '2026-12-01', today)).toBe(false)
    // On Sunday the week is not over yet; on Monday it is.
    expect(hasEnded('w', '2026-11-30', '2026-12-06')).toBe(false)
    // A week anchored on its first trading day (Tuesday after a holiday) ends on its Sunday.
    expect(hasEnded('w', '2026-10-06', '2026-10-11')).toBe(false)
    expect(hasEnded('w', '2026-10-06', '2026-10-12')).toBe(true)
    expect(hasEnded('m', '2026-02-01', '2026-02-28')).toBe(false)
    expect(hasEnded('m', '2026-02-01', '2026-03-01')).toBe(true)
  })
})

describe('isCurrentPeriod / periodLabel', () => {
  const today = '2026-12-09' // Wednesday
  it('names the current week and month, whatever weekday the week starts on', () => {
    expect(isCurrentPeriod('w', '2026-12-08', today)).toBe(true)
    expect(periodLabel('w', '2026-12-07', today)).toBe('本週')
    expect(periodLabel('m', '2026-12-01', today)).toBe('本月')
    expect(isCurrentPeriod('w', '2026-11-30', today)).toBe(false)
  })

  it('reads days as m/d, months as 11月 and weeks as their Monday to Friday', () => {
    expect(periodLabel('d', '2026-12-04', today)).toBe('12/4')
    expect(periodLabel('m', '2026-11-01', today)).toBe('11月')
    expect(periodLabel('w', '2026-11-30', today)).toBe('11/30–12/4')
    expect(periodLabel('w', '2026-11-23', today)).toBe('11/23–27')
    // A week starting on Tuesday after a holiday still reads as its calendar week.
    expect(periodLabel('w', '2026-10-06', today)).toBe('10/5–9')
  })
})

describe('yearBreaks', () => {
  it('heads each year other than the current one at its newest row', () => {
    const anchors = ['2026-01-05', '2026-01-02', '2025-12-31', '2025-12-30', '2024-12-31']
    expect([...yearBreaks(anchors, '2026')]).toEqual([
      ['2025-12-31', '2025'],
      ['2024-12-31', '2024'],
    ])
  })

  it('heads the first row when the list starts in an earlier year', () => {
    expect([...yearBreaks(['2025-12-31'], '2026')]).toEqual([['2025-12-31', '2025']])
    expect(yearBreaks(['2026-12-04'], '2026').size).toBe(0)
  })
})

const flowOf = (detail: ReturnType<typeof reportDetail>, key: string) =>
  detail.rows.find((r) => r.key === key)?.flow

describe('reportDetail', () => {
  it('keeps the rows a 2010 report lacks, empty and named, never as zero', () => {
    const detail = reportDetail(
      normalizeInstitutionalTotals(institutionalTotalsSchema.parse(old2010))!,
    )
    expect(detail.rows.map((r) => r.key)).toEqual([
      'foreign',
      'foreignDealer',
      'trust',
      'dealer',
      'dealerSelf',
      'dealerHedge',
      'total',
    ])
    expect(flowOf(detail, 'dealerSelf')).toBeNull()
    expect(flowOf(detail, 'foreignDealer')).toBeNull()
    expect(flowOf(detail, 'dealer')).not.toBeNull()
    expect(detail.missing).toEqual(['自營商的自行買賣與避險', '外資自營商'])
    expect(detail.span).toBeNull()
  })

  it('names only 外資自營商 as missing once the dealer split exists (2015)', () => {
    const detail = reportDetail(
      normalizeInstitutionalTotals(institutionalTotalsSchema.parse(old2015))!,
    )
    expect(flowOf(detail, 'dealerSelf')).not.toBeNull()
    expect(detail.missing).toEqual(['外資自營商'])
  })

  it('has nothing missing in a current month and states the span it covers', () => {
    const detail = reportDetail(
      normalizeInstitutionalSpan(institutionalTotalsSchema.parse(month202611), 'm')!,
    )
    expect(detail.missing).toEqual([])
    expect(detail.span).toEqual({ from: '2026-11-01', to: '2026-11-30' })
  })
})

/** Runs one period's query through a real QueryClient; at most four requests in this file. */
async function run(period: 'd' | 'w', anchor: string, today: string) {
  const client = new QueryClient()
  const options = reportQueryOptions({ market: 'twse', period, anchor, today })
  const data = await client.fetchQuery(options)
  const query = client
    .getQueryCache()
    .find<InstitutionalReport | null>({ queryKey: options.queryKey })!
  return {
    data,
    staleTime: options.staleTime(query),
    refetchInterval: options.refetchInterval(query),
  }
}

describe('reportQueryOptions', () => {
  const calls: string[] = []
  const answers = new Map<string, unknown>([
    ['dayDate=20150105', old2015],
    ['weekDate=20261130', week20261130],
  ])
  beforeEach(() => {
    fakeBrowser.reset()
    resetReportBuckets()
    calls.length = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        calls.push(url)
        const hit = [...answers].find(([part]) => url.includes(part))?.[1]
        return new Response(JSON.stringify(hit ?? unpublished))
      }),
    )
  })
  afterEach(() => vi.unstubAllGlobals())

  it('reads an ended period from storage without asking the exchange', async () => {
    const stored = normalizeInstitutionalTotals(institutionalTotalsSchema.parse(old2015))!
    await saveReport('twse', 'd', '2015-01-05', stored)
    const result = await run('d', '2015-01-05', '2026-12-07')
    expect(result.data).toEqual(stored)
    expect(calls).toEqual([])
  })

  it('saves a final report and then stops refetching it', async () => {
    const result = await run('d', '2015-01-05', '2026-12-07')
    expect(calls).toHaveLength(1)
    expect(result.data).toMatchObject({ date: '2015-01-05' })
    expect(await loadReport('twse', 'd', '2015-01-05')).toEqual(result.data)
    expect(result.staleTime).toBe(Infinity)
    expect(result.refetchInterval).toBe(false)
  })

  it('never saves an empty answer, and stops asking only once the period has settled', async () => {
    // A weekday holiday the calendar does not know, two years back: settled.
    const old = await run('d', '2024-02-08', '2026-12-07')
    expect(old.data).toBeNull()
    expect(old.staleTime).toBe(Infinity)
    expect(old.refetchInterval).toBe(false)
    // Yesterday came back empty (not out yet, or a holiday): ask again later.
    const recent = await run('d', '2026-12-04', '2026-12-05')
    expect(recent.data).toBeNull()
    expect(recent.staleTime).toBe(30 * 60_000)
    expect(recent.refetchInterval).toBe(30 * 60_000)
    expect(await loadReport('twse', 'd', '2024-02-08')).toBeUndefined()
    expect(await loadReport('twse', 'd', '2026-12-04')).toBeUndefined()
  })

  it('keeps the current week fresh and out of storage', async () => {
    const result = await run('w', '2026-11-30', '2026-12-03')
    expect(result.data).toMatchObject({ period: 'w', from: '2026-11-30', to: '2026-12-04' })
    expect(result.staleTime).toBe(30 * 60_000)
    expect(result.refetchInterval).toBe(30 * 60_000)
    expect(await loadReport('twse', 'w', '2026-11-30')).toBeUndefined()
    expect(calls).toHaveLength(1)
  })
})

describe('isUnchanging', () => {
  it('waits for nothing yet, a week for no report, and core’s rule for a report', () => {
    expect(isUnchanging(undefined, 'd', '2020-01-02', '2026-12-07')).toBe(false)
    expect(isUnchanging(null, 'w', '2026-11-23', '2026-12-07')).toBe(true)
    expect(isUnchanging(null, 'w', '2026-11-30', '2026-12-07')).toBe(false)
    expect(isUnchanging(null, 'm', '2026-11-01', '2026-12-07')).toBe(false)
    expect(isUnchanging(null, 'm', '2026-11-01', '2026-12-08')).toBe(true)
  })
})
