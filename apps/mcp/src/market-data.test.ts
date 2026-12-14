import { afterEach, describe, expect, it, vi } from 'vitest'

import { cached } from './market-data'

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
