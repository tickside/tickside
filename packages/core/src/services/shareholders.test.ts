import { describe, expect, it, vi } from 'vitest'

import type { TdccQuerySession } from '../data/sources/tdcc/query'
import type { ShareholderDistribution } from '../domain/chips'
import {
  distributionCandidates,
  distributionEndAt,
  fetchDistributionHistory,
  fetchDistributionWeek,
  fetchMajorHolderHistory,
  recheckEmptyWeeks,
} from './shareholders'

const week = (date: string): ShareholderDistribution => ({
  date,
  levels: [],
  totalHolders: 1,
  totalShares: 1,
})

/**
 * A session that lists `listed` and has data for the days in `has`; with `expiredUntilReset`,
 * it answers nothing until `reset`, as an expired TDCC session does.
 */
function fakeSession(listed: string[], has: string[], { expiredUntilReset = false } = {}) {
  const asked: string[] = []
  let expired = expiredUntilReset
  let resets = 0
  const session: TdccQuerySession = {
    dates: () => Promise.resolve(listed),
    // Each reset is a new session.
    query: (_code, date, _signal, onAnswered) => {
      asked.push(date)
      onAnswered?.(resets)
      return Promise.resolve(!expired && has.includes(date) ? week(date) : null)
    },
    reset: () => {
      expired = false
      resets++
    },
  }
  return { session, asked, resets: () => resets }
}

describe('distributionCandidates', () => {
  const listed = ['2026-12-04', '2026-02-13', '2026-02-05']
  it('uses the listed date, skips a listed-range week with none, tries Friday then Thursday before', () => {
    expect(distributionCandidates(listed, '2026-11-30')).toEqual(['2026-12-04'])
    // 2026-02-16 (春節) has no business day, so TDCC lists nothing for it.
    expect(distributionCandidates(listed, '2026-02-16')).toEqual([])
    expect(distributionCandidates(listed, '2026-01-26')).toEqual([
      '2026-01-30',
      '2026-01-29',
      '2026-01-28',
      '2026-01-27',
      '2026-01-26',
    ])
  })
})

const run = (monday: string, empty: boolean | undefined) => ({ monday, empty })

describe('distributionEndAt', () => {
  const listed = ['2026-01-16', '2026-01-09']
  it('ends at the start of an empty run once its older week is past the list', () => {
    // 01-05 is listed and empty (not yet listed stock), 12-29 and 12-22 are past the list.
    const weeks = [run('2026-01-12', false), run('2026-01-05', true), run('2025-12-29', true)]
    expect(distributionEndAt(weeks, listed)).toEqual({ from: 1, to: 2 })
    expect(distributionEndAt([...weeks, run('2025-12-22', true)], listed)).toEqual({
      from: 1,
      to: 2,
    })
  })
  it('needs two answered empty weeks, not one, a pending one or a gap inside the list', () => {
    expect(
      distributionEndAt([run('2026-01-12', false), run('2026-01-05', true)], listed),
    ).toBeNull()
    expect(
      distributionEndAt(
        [run('2026-01-05', true), run('2025-12-29', undefined), run('2025-12-22', true)],
        listed,
      ),
    ).toBeNull()
    expect(distributionEndAt([run('2026-01-12', true), run('2026-01-05', true)], listed)).toBeNull()
  })
})

describe('fetchDistributionWeek and recheckEmptyWeeks', () => {
  it('tries Friday back to Monday past the list and stops at the first answer', async () => {
    const { session, asked } = fakeSession(['2026-01-16'], ['2024-02-07'])
    const found = await fetchDistributionWeek('tse:2330', session, ['2026-01-16'], '2024-02-05')
    expect(found?.date).toBe('2024-02-07')
    expect(asked).toEqual(['2024-02-09', '2024-02-08', '2024-02-07'])
  })
  it('reports an empty week by the session that answered its first day', async () => {
    let generation = 1
    const session: TdccQuerySession = {
      dates: () => Promise.resolve(['2026-01-16']),
      reset: () => {},
      query: (_code, _date, _signal, onAnswered) => {
        onAnswered?.(generation++)
        return Promise.resolve(null)
      },
    }
    const reported: number[] = []
    const found = await fetchDistributionWeek(
      'tse:2330',
      session,
      ['2026-01-16'],
      '2025-12-22',
      undefined,
      (g) => reported.push(g),
    )
    expect(found).toBeNull()
    // Five days asked, each by a newer session: the first day's vouches for the least.
    expect(reported).toEqual([1])
  })
  it('keeps the weeks empty after one request when the session answers a known day', async () => {
    const { session, asked, resets } = fakeSession(['2026-01-16'], ['2026-01-16'])
    const answers = await recheckEmptyWeeks('tse:2330', session, ['2026-01-16'], {
      known: '2026-01-16',
      mondays: ['2025-12-29', '2025-12-22'],
    })
    expect(answers).toEqual([null, null])
    expect(asked).toEqual(['2026-01-16'])
    expect(resets()).toBe(0)
  })
  it('asks again only the weeks an earlier session answered, when the known day answers', async () => {
    const { session, asked, resets } = fakeSession(['2026-01-16'], ['2026-01-16', '2025-12-26'])
    const answers = await recheckEmptyWeeks('tse:2330', session, ['2026-01-16'], {
      known: '2026-01-16',
      mondays: ['2025-12-29', '2025-12-22'],
      // 12-29 was answered in this session; 12-22 in one since replaced (handed over, expired).
      answeredIn: [0, -1],
    })
    expect(answers.map((a) => a?.date ?? null)).toEqual([null, '2025-12-26'])
    expect(asked).toEqual(['2026-01-16', '2025-12-26'])
    expect(resets()).toBe(0)
  })
  it('asks the weeks again in a new session when the known day fails', async () => {
    const { session, resets } = fakeSession(['2026-01-16'], ['2026-01-16', '2025-12-26'], {
      expiredUntilReset: true,
    })
    const answers = await recheckEmptyWeeks('tse:2330', session, ['2026-01-16'], {
      known: '2026-01-16',
      mondays: ['2025-12-22', '2025-12-15'],
    })
    expect(resets()).toBe(1)
    expect(answers.map((a) => a?.date ?? null)).toEqual(['2025-12-26', null])
  })
  it('asks the whole run again, listed weeks included: a dead session may have answered them', async () => {
    const listed = ['2026-01-16', '2026-01-09', '2026-01-02']
    const { session, asked } = fakeSession(listed, ['2026-01-09'], { expiredUntilReset: true })
    const answers = await recheckEmptyWeeks('tse:2330', session, listed, {
      known: '2026-01-16',
      mondays: ['2026-01-05', '2025-12-29', '2025-12-22'],
    })
    expect(answers.map((a) => a?.date ?? null)).toEqual(['2026-01-09', null, null])
    // The known day, one request per listed week, Friday to Monday past the list.
    expect(asked).toHaveLength(1 + 1 + 1 + 5)
  })
})

describe('fetchDistributionHistory', () => {
  it('pages listed weeks, then probes older ones, and stops two empty weeks past the range', async () => {
    const listed = ['2026-01-16', '2026-01-09']
    // 2025-12-26 (Fri) closed: the Thursday answers. 2025-12-19 has nothing although older weeks do.
    const has = ['2026-01-16', '2026-01-09', '2026-01-02', '2025-12-25', '2025-12-12']
    const { session, asked } = fakeSession(listed, has)
    const id = 'tse:2330' as const
    const first = await fetchDistributionHistory(id, session, { count: 3 })
    expect(first.weeks.map((w) => w.date)).toEqual(['2026-01-16', '2026-01-09', '2026-01-02'])
    expect(first.next).toBe('2025-12-28')
    const second = await fetchDistributionHistory(id, session, {
      latest: first.next!,
      count: 10,
      maxRequests: Infinity,
    })
    expect(second.weeks.map((w) => w.date)).toEqual(['2025-12-25', '2025-12-12'])
    expect(second.missing).toEqual(['2025-12-15'])
    expect(second.next).toBeNull()
    // Friday first, then Thursday, for each week past the list.
    expect(asked).toContain('2025-12-26')
    expect(asked.indexOf('2025-12-26')).toBeLessThan(asked.indexOf('2025-12-25'))
  })

  it('finds a week whose last business day was a Wednesday', async () => {
    // 2024-02-07: Thursday and Friday were 春節 (data-sources §7.2).
    const { session } = fakeSession(['2026-01-16'], ['2024-02-07'])
    const page = await fetchDistributionHistory('tse:2330', session, {
      latest: '2024-02-09',
      count: 1,
    })
    expect(page.weeks.map((w) => w.date)).toEqual(['2024-02-07'])
  })

  it('asks the empty run again in a new session before calling it the end', async () => {
    const { session, resets } = fakeSession(['2026-01-16'], ['2025-12-12', '2025-12-05'], {
      expiredUntilReset: true,
    })
    const page = await fetchDistributionHistory('tse:2330', session, {
      latest: '2025-12-14',
      count: 2,
      maxRequests: Infinity,
    })
    expect(resets()).toBe(1)
    expect(page.weeks.map((w) => w.date)).toEqual(['2025-12-12', '2025-12-05'])
    expect(page.missing).toEqual([])
    expect(page.next).not.toBeNull()
  })

  it('asks the empty run again when another session answers the known week', async () => {
    // The session dies after its first answer (12-12) and answers 12-08 and 12-01 empty; before
    // the end is checked another call replaces it (MCP tools run side by side), and the new one
    // has data for both weeks.
    const has = ['2025-12-12', '2025-12-05', '2025-11-28']
    let generation = 0
    let asked = 0
    const session: TdccQuerySession = {
      dates: () => Promise.resolve(['2026-01-16']),
      reset: () => {},
      query: (_code, date, _signal, onAnswered) => {
        asked++
        if (asked === 12) generation = 1
        onAnswered?.(generation)
        const alive = generation === 1 || asked === 1
        return Promise.resolve(alive && has.includes(date) ? week(date) : null)
      },
    }
    const page = await fetchDistributionHistory('tse:2330', session, {
      latest: '2025-12-14',
      count: 3,
      maxRequests: Infinity,
    })
    expect(page.weeks.map((w) => w.date)).toEqual(['2025-12-12', '2025-12-05', '2025-11-28'])
    expect(page.next).not.toBeNull()
  })

  it('ends with one check of a known week when the session is alive', async () => {
    const { session, asked, resets } = fakeSession(['2026-01-16'], ['2026-01-16', '2025-12-12'])
    const page = await fetchDistributionHistory('tse:2330', session, {
      latest: '2025-12-14',
      count: 5,
    })
    expect(page).toEqual({ weeks: [week('2025-12-12')], missing: [], next: null })
    expect(resets()).toBe(0)
    // One week found (Friday), two empty weeks of five days each, one check.
    expect(asked).toHaveLength(1 + 10 + 1)
    expect(asked.at(-1)).toBe('2025-12-12')
  })

  it('keeps a page within its request budget and resumes where it stopped', async () => {
    // Every week past the list answers on its Friday except 12-15's (five requests).
    const has = ['2026-01-16', '2026-01-09', '2026-01-02', '2025-12-26', '2025-12-12']
    const { session, asked } = fakeSession(['2026-01-16'], has)
    const page = await fetchDistributionHistory('tse:2330', session, { count: 13, maxRequests: 9 })
    expect(asked.length).toBeLessThanOrEqual(9)
    expect(page.weeks.map((w) => w.date)).toEqual([
      '2026-01-16',
      '2026-01-09',
      '2026-01-02',
      '2025-12-26',
    ])
    // 12-15 came back empty and the next week would not fit: it may be the range's end, so it
    // is left for the next page rather than reported missing.
    expect(page.missing).toEqual([])
    expect(page.next).toBe('2025-12-21')
    const rest = await fetchDistributionHistory('tse:2330', session, {
      latest: page.next!,
      count: 2,
    })
    expect(rest.weeks.map((w) => w.date)).toEqual(['2025-12-12'])
    expect(rest.missing).toEqual(['2025-12-15'])
  })

  it('leaves an unsettled empty run for the next page instead of calling it missing', async () => {
    const { session } = fakeSession(['2026-01-16'], ['2026-01-16', '2026-01-09'])
    // 01-09 found; 12-29 empty (5); 12-22 would need 5 more: over the budget of 8.
    const page = await fetchDistributionHistory('tse:2330', session, {
      latest: '2026-01-11',
      count: 13,
      maxRequests: 8,
    })
    expect(page.weeks.map((w) => w.date)).toEqual(['2026-01-09'])
    expect(page.missing).toEqual([])
    expect(page.next).toBe('2026-01-04')
    const end = await fetchDistributionHistory('tse:2330', session, {
      latest: page.next!,
      count: 13,
    })
    expect(end).toMatchObject({ weeks: [], missing: [], next: null })
  })

  it('replays the empty run of a dead session from its first week, across a skipped week', async () => {
    // 02-16 (春節) is not listed, so it is skipped inside the run 02-23, 02-09, 02-02.
    const listed = ['2026-02-27', '2026-02-13']
    const has = ['2026-02-27', '2026-02-13', '2026-01-30']
    const { session, resets } = fakeSession(listed, has, { expiredUntilReset: true })
    const page = await fetchDistributionHistory('tse:2330', session, {
      count: 4,
      maxRequests: Infinity,
    })
    expect(resets()).toBe(1)
    expect(page.weeks.map((w) => w.date)).toEqual(['2026-02-27', '2026-02-13', '2026-01-30'])
    expect(page.missing).toEqual(['2026-02-02'])
  })

  it('does not end the history on empty weeks inside the listed range', async () => {
    // A stock listed recently: TDCC lists the weeks, but has nothing for it before 01-09.
    const listed = ['2026-01-16', '2026-01-09', '2026-01-02', '2025-12-26']
    const { session } = fakeSession(listed, ['2026-01-16', '2026-01-09'])
    const page = await fetchDistributionHistory('tse:2330', session, { count: 4 })
    expect(page.next).not.toBeNull()
    expect(page.missing).toEqual(['2025-12-29', '2025-12-22'])
  })

  it('refuses a security TDCC does not cover', async () => {
    const { session } = fakeSession(['2026-12-04'], [])
    await expect(fetchDistributionHistory('us:AAPL', session, { count: 1 })).rejects.toThrow(
      RangeError,
    )
  })
})

describe('fetchMajorHolderHistory', () => {
  it('asks two years at a time and ends at Yahoo’s start', async () => {
    const urls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        urls.push(decodeURIComponent(url))
        return Promise.resolve(new Response(JSON.stringify({ list: [] })))
      }),
    )
    const recent = await fetchMajorHolderHistory('tse:2330', { to: '2026-12-07' })
    expect(urls[0]).toContain('date=2024-12-08T00:00:00+08:00-2026-12-07T23:59:59+08:00')
    expect(recent.next).toBe('2024-12-07')
    const oldest = await fetchMajorHolderHistory('tse:2330', { to: '2020-06-30' })
    expect(urls[1]).toContain('date=2019-11-01T00:00:00+08:00-2020-06-30')
    expect(oldest.next).toBeNull()
    vi.unstubAllGlobals()
  })
})
