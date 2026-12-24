import { afterEach, describe, expect, it, vi } from 'vitest'

import { fetchTwseHolidays } from '@tickside/core/data/sources/twse/holiday-schedule'

import { cached, liveMarketData } from './market-data'

vi.mock('@tickside/core/data/sources/twse/holiday-schedule', { spy: true })

afterEach(() => {
  vi.useRealTimers()
  vi.mocked(fetchTwseHolidays).mockReset()
})

describe('cached', () => {
  it('shares one request in flight even when the TTL depends on the answer', async () => {
    vi.useFakeTimers()
    let loads = 0
    let resolve!: (value: string) => void
    const get = cached(
      (value: string) => (value === 'ok' ? 60_000 : 1_000),
      () => {
        loads += 1
        return new Promise<string>((r) => (resolve = r))
      },
    )
    const first = get()
    vi.advanceTimersByTime(5_000)
    const second = get()
    resolve('ok')
    expect(await Promise.all([first, second])).toEqual(['ok', 'ok'])
    expect(loads).toBe(1)

    // Then the answer's own TTL applies, from when the request started.
    vi.advanceTimersByTime(50_000)
    void get()
    expect(loads).toBe(1)
    vi.advanceTimersByTime(10_000)
    void get()
    expect(loads).toBe(2)
  })

  it('forgets a failed request', async () => {
    let loads = 0
    const get = cached(60_000, async () => {
      loads += 1
      if (loads === 1) throw new Error('down')
      return 'ok'
    })
    await expect(get()).rejects.toThrow('down')
    expect(await get()).toBe('ok')
  })
})

it('keeps a failed holiday calendar for a few minutes, then asks again', async () => {
  vi.useFakeTimers({ now: new Date('2026-12-07T10:00:00+08:00') })
  const upstream = vi.mocked(fetchTwseHolidays)
  upstream.mockRejectedValueOnce(new Error('503')).mockResolvedValueOnce(['2026-12-25'])
  const data = liveMarketData()
  // Every weekday counts as open meanwhile, and repeated checks do not repeat the request.
  expect(await data.holidays('tse', 2026)).toEqual(new Set())
  expect(await data.holidays('tse', 2026)).toEqual(new Set())
  expect(upstream).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(6 * 60_000)
  expect(await data.holidays('tse', 2026)).toEqual(new Set(['2026-12-25']))
  expect(upstream).toHaveBeenCalledTimes(2)
})

it('asks for each year of the schedule once, and another only when the days around today reach it', async () => {
  vi.useFakeTimers({ now: new Date('2026-12-07T10:00:00+08:00') })
  const upstream = vi.mocked(fetchTwseHolidays)
  upstream.mockImplementation(async (year) => [`${year}-01-01`])
  const data = liveMarketData()
  await Promise.all([data.holidays('tse', 2025), data.holidays('tse', 2026)])
  expect(await data.holidays('fut', 2026)).toEqual(new Set(['2026-01-01']))
  expect(upstream.mock.calls.map(([year]) => year)).toEqual([2025, 2026])

  // A week before the year ends, the next trading day is still this year's.
  vi.setSystemTime(new Date('2026-12-28T10:00:00+08:00'))
  await data.holidays('tse', 2026)
  expect(upstream.mock.calls.map(([year]) => year)).not.toContain(2027)

  // On the 31st the next trading day is next year's, past its holiday.
  vi.setSystemTime(new Date('2026-12-31T10:00:00+08:00'))
  expect(await data.holidays('tse', 2026)).toEqual(new Set(['2026-01-01', '2027-01-01']))
})

it('still has this year when the next one fails', async () => {
  vi.useFakeTimers({ now: new Date('2026-12-31T10:00:00+08:00') })
  vi.mocked(fetchTwseHolidays).mockImplementation(async (year) => {
    if (year === 2027) throw new Error('503')
    return ['2026-12-25']
  })
  expect(await liveMarketData().holidays('tse', 2026)).toEqual(new Set(['2026-12-25']))
})

it("has last year's closures while the previous trading day is in it", async () => {
  // New Year's Day 2028 is a Saturday, observed on Friday 12/31, which only 2027's schedule lists.
  vi.useFakeTimers({ now: new Date('2028-01-03T08:30:00+08:00') })
  vi.mocked(fetchTwseHolidays).mockImplementation(async (year) =>
    year === 2027 ? ['2027-12-31'] : ['2028-01-01'],
  )
  expect(await liveMarketData().holidays('tse', 2028)).toEqual(
    new Set(['2028-01-01', '2027-12-31']),
  )
})
