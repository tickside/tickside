import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import type { HolderWeek, ShareholderDistribution } from '@tickside/core/domain/chips'
import {
  distributionCandidates,
  fetchMajorHolderHistory,
} from '@tickside/core/services/shareholders'
import { flushWeeks, loadWeek, resetWeeks, saveWeek } from '@/platform/user-data/tdcc-weeks-storage'

import {
  distributionRows,
  distributionWeekOptions,
  distributionWeeks,
  probingEnd,
  holderMetrics,
  holderPages,
  joinHolderPages,
  reachesHolderStart,
  TdccAccessError,
  type DistributionWeek,
} from './holder-history'

const access = vi.hoisted(() => ({ granted: true }))
vi.mock('@/platform/permissions', () => ({
  TDCC_QUERY_ORIGINS: ['https://www.tdcc.com.tw/*'],
  hasHostAccess: vi.fn<() => Promise<boolean>>(async () => access.granted),
  requestHostAccess: vi.fn<() => Promise<boolean>>(),
  onPermissionsChanged: vi.fn<() => () => void>(() => () => {}),
}))

const tdcc = vi.hoisted(() => ({
  answer: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}))
vi.mock('@tickside/core/data/sources/yahoo/holder-stats', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  // Pages are cut by core without the network; the answer itself does not matter here.
  fetchYahooHolderStats: vi.fn<() => Promise<HolderWeek[]>>(async () => []),
}))
// TDCC's session is the fake; core's week logic runs as it is.
vi.mock('@tickside/core/data/sources/tdcc/query', () => ({
  createTdccQuerySession: () => ({
    dates: async () => [],
    query: (...args: unknown[]) => tdcc.answer(...args),
    reset: () => {},
  }),
}))

const week = (date: string, over1000 = 0.8): ShareholderDistribution => ({
  date,
  levels: Array.from({ length: 15 }, (_, i) => ({
    level: i + 1,
    holders: 100 * (i + 1),
    shares: 1_000_000 * (i + 1),
    ratio: i === 14 ? over1000 : (1 - over1000) / 14,
  })),
  totalHolders: 12_000,
  totalShares: 120_000_000,
})

const older = (today: string) => holderPages(today, 10).slice(1)

describe('holderPages', () => {
  it('leaves no gap between the pages as core cuts them, and stops at the page reaching Yahoo’s start', async () => {
    const pages = holderPages('2026-12-07', 10)
    expect(pages.map((p) => p.live)).toEqual([true, false, false, false])
    expect(reachesHolderStart(pages.at(-1)!)).toBe(true)
    // Core's `next` is the day before a page begins: the page after it has that one, and at most
    // the rest of its month besides.
    for (const [i, page] of pages.entries()) {
      const { next } = await fetchMajorHolderHistory('tse:2330', { to: page.to })
      const after = pages[i + 1]?.to ?? null
      expect(after?.slice(0, 7)).toBe(next?.slice(0, 7))
      expect((after ?? '') >= (next ?? '')).toBe(true)
    }
  })

  it('has the same older pages on another day of the month, so that they are found on disk', () => {
    expect(older('2026-12-08')).toEqual(older('2026-12-07'))
    expect(older('2026-12-08').map(({ to }) => to)).toEqual([
      '2024-12-31',
      '2023-01-31',
      '2021-01-31',
    ])
  })

  it('asks for one page by default', () => {
    expect(holderPages('2026-12-07', 1)).toEqual([{ to: '2026-12-07', live: true }])
  })
})

const holderWeek = (date: string): HolderWeek => ({
  date,
  majorHolders: 1,
  majorRatio: 0.8,
  foreignRatio: 0.7,
  directorRatio: 0.06,
})

describe('joinHolderPages', () => {
  it('stops at the first page not loaded, so a missing page never reads as continuous', () => {
    const weeks = joinHolderPages([
      [holderWeek('2026-12-04')],
      undefined,
      [holderWeek('2022-12-02')],
    ])
    expect(weeks.map((x) => x.date)).toEqual(['2026-12-04'])
  })

  it('keeps a week once when two pages both carry it', () => {
    const weeks = joinHolderPages([
      [holderWeek('2024-12-13'), holderWeek('2024-12-06')],
      [holderWeek('2024-12-06')],
    ])
    expect(weeks.map((x) => x.date)).toEqual(['2024-12-13', '2024-12-06'])
  })
})

describe('holderMetrics', () => {
  it('leaves out what an ETF has no figures for, but keeps a stock’s metric with a gap', () => {
    const etf: HolderWeek[] = [
      {
        date: '2026-12-04',
        majorHolders: null,
        majorRatio: null,
        foreignRatio: 0.03,
        directorRatio: null,
      },
    ]
    expect(holderMetrics(etf)).toEqual(['foreignRatio'])
    const stock: HolderWeek[] = [
      {
        date: '2026-07-09',
        majorHolders: null,
        majorRatio: null,
        foreignRatio: 0.69,
        directorRatio: 0.06,
      },
      {
        date: '2026-07-03',
        majorHolders: 1500,
        majorRatio: 0.85,
        foreignRatio: 0.7,
        directorRatio: 0.06,
      },
    ]
    expect(holderMetrics(stock)).toEqual([
      'majorHolders',
      'majorRatio',
      'foreignRatio',
      'directorRatio',
    ])
  })
})

describe('distributionWeeks', () => {
  // TDCC lists the week's last business day; the Lunar New Year week has none.
  const listed = ['2026-03-06', '2026-02-26', '2026-02-13', '2026-02-06']

  it('skips a listed-range week without a date and tries Friday then Thursday past the list', () => {
    const weeks = distributionWeeks(listed, 6)
    expect(weeks.map((w) => w.monday)).toEqual([
      '2026-03-02',
      '2026-02-23',
      // 2026-02-16 (Lunar New Year) has no business day and is not asked.
      '2026-02-09',
      '2026-02-02',
      '2026-01-26',
      '2026-01-19',
    ])
    expect(weeks[1]!.candidates).toEqual(['2026-02-26'])
    // Past the list, the days to try are core's, Friday first.
    expect(weeks[4]!.candidates).toEqual(distributionCandidates(listed, '2026-01-26'))
    expect(weeks[4]!.date).toBe('2026-01-30')
  })

  it('has nothing to ask before the list is known', () => {
    expect(distributionWeeks([], 12)).toEqual([])
  })
})

const row = (monday: string, state: 'ready' | 'empty' | 'pending') => ({ monday, state })

describe('probingEnd', () => {
  const oldestListed = '2025-12-12'

  it('follows up an empty week past the list until a later week answers', () => {
    expect(
      probingEnd(
        [row('2023-09-18', 'ready'), row('2023-09-11', 'empty'), row('2023-09-04', 'pending')],
        oldestListed,
      ),
    ).toBe(true)
    expect(probingEnd([row('2024-03-25', 'empty'), row('2024-03-18', 'ready')], oldestListed)).toBe(
      false,
    )
  })

  it('does not treat an empty week inside TDCC’s list as a possible end', () => {
    expect(
      probingEnd([row('2026-07-06', 'empty'), row('2026-06-29', 'pending')], oldestListed),
    ).toBe(false)
  })
})

describe('distributionRows', () => {
  const weeks: DistributionWeek[] = ['2026-11-30', '2026-11-23', '2026-11-16', '2026-11-09'].map(
    (monday) => ({ monday, date: monday, candidates: [monday] }),
  )

  it('compares a week with the one before only when that week has figures', () => {
    const rows = distributionRows(weeks, [
      { data: week('2026-12-04', 0.84), isError: false, error: null },
      { data: null, isError: false, error: null },
      { data: week('2026-11-20', 0.83), isError: false, error: null },
      { isError: true, error: new Error('down') },
    ])
    expect(rows.map((r) => r.state)).toEqual(['ready', 'empty', 'ready', 'error'])
    // 11/30's week before (11/23) is empty: no change is shown rather than one against 11/16.
    expect(rows[0]!.previous).toBeNull()
    expect(rows[2]!.previous).toBeNull()
    expect(rows[0]!.date).toBe('2026-12-04')
    expect(rows[0]!.concentration?.over1000Lots.ratio).toBeCloseTo(0.84)
  })

  it('pairs adjacent weeks', () => {
    const rows = distributionRows(weeks.slice(0, 2), [
      { data: week('2026-12-04', 0.84), isError: false, error: null },
      { data: week('2026-11-27', 0.83), isError: false, error: null },
    ])
    expect(rows[0]!.previous?.date).toBe('2026-11-27')
  })
})

describe('distributionWeekOptions', () => {
  const target: DistributionWeek = {
    monday: '2026-11-23',
    date: '2026-11-27',
    candidates: ['2026-11-27'],
  }
  const run = (latest: ShareholderDistribution | null = null) =>
    distributionWeekOptions({
      id: 'tse:2330',
      week: target,
      listed: ['2026-11-27', '2026-11-20'],
      latest: () => latest,
    }).queryFn({ signal: new AbortController().signal })

  beforeEach(() => {
    fakeBrowser.reset()
    resetWeeks()
    access.granted = true
    tdcc.answer.mockReset()
  })

  it('asks TDCC for the listed day once and keeps the answer for the next visit', async () => {
    tdcc.answer.mockResolvedValue(week('2026-11-27'))
    expect((await run())?.date).toBe('2026-11-27')
    expect(tdcc.answer).toHaveBeenCalledWith(
      '2330',
      '2026-11-27',
      expect.anything(),
      expect.any(Function),
    )
    await flushWeeks()
    resetWeeks()
    expect((await run())?.date).toBe('2026-11-27')
    expect(tdcc.answer).toHaveBeenCalledTimes(1)
  })

  it('uses the CSV’s newest week instead of asking for it', async () => {
    expect((await run(week('2026-11-27')))?.date).toBe('2026-11-27')
    expect(tdcc.answer).not.toHaveBeenCalled()
    expect((await loadWeek('2330', '2026-11-23'))?.date).toBe('2026-11-27')
  })

  it('does not ask TDCC without the permission, even for a week the CSV has not', async () => {
    access.granted = false
    await expect(run()).rejects.toBeInstanceOf(TdccAccessError)
    expect(tdcc.answer).not.toHaveBeenCalled()
  })

  // The section shows nothing of TDCC's form without the permission (only the CSV week and
  // Yahoo above, ADR 0014); the query itself still serves a stored week without asking.
  it('serves a stored week without asking TDCC, whatever the permission', async () => {
    await saveWeek('2330', '2026-11-23', week('2026-11-27'))
    access.granted = false
    expect((await run())?.date).toBe('2026-11-27')
  })

  it('neither shows nor keeps an empty answer', async () => {
    tdcc.answer.mockResolvedValue(null)
    expect(await run()).toBeNull()
    await flushWeeks()
    expect(await loadWeek('2330', '2026-11-23')).toBeUndefined()
  })
})
