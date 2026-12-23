import { afterEach, describe, expect, it, vi } from 'vitest'

import { fetchTaiwanHolidays } from '@tickside/core/services/calendars'

import { cached, liveMarketData } from './market-data'

vi.mock('@tickside/core/services/calendars', { spy: true })

afterEach(() => vi.useRealTimers())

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
  vi.useFakeTimers()
  const upstream = vi.mocked(fetchTaiwanHolidays)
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
