import { describe, expect, it } from 'vitest'

import { createRateLimiter, memoryLimiterStore, waitTime } from './rate-limiter'

/** Deterministic clock whose sleep advances time instead of waiting. */
function fakeClock(start = 0) {
  let now = start
  return {
    now: () => now,
    sleep: async (ms: number) => {
      now += ms
    },
  }
}

describe('waitTime', () => {
  it('allows a start while fewer than `limit` starts are inside the window', () => {
    expect(waitTime([0, 1000, 2000], 3000, 4, 5000)).toBe(0)
  })

  it('waits until the oldest relevant start leaves the window', () => {
    expect(waitTime([0, 1000, 2000, 3000], 3500, 4, 5000)).toBe(1500)
  })

  it('ignores starts already outside the window', () => {
    expect(waitTime([-6000, 1000, 2000, 3000], 3500, 4, 5000)).toBe(0)
  })
})

describe('createRateLimiter', () => {
  it('never starts more than `limit` tasks within any window', async () => {
    const clock = fakeClock()
    const limiter = createRateLimiter({ limit: 4, windowMs: 5000, ...clock })
    const starts: number[] = []
    await Promise.all(
      Array.from({ length: 9 }, () => limiter.schedule(async () => starts.push(clock.now()))),
    )
    expect(starts).toEqual([0, 0, 0, 0, 5000, 5000, 5000, 5000, 10000])
  })

  it('shares one budget across limiters backed by the same store (popup + side panel)', async () => {
    const clock = fakeClock()
    const store = memoryLimiterStore()
    const popup = createRateLimiter({ limit: 2, windowMs: 1000, store, ...clock })
    const sidePanel = createRateLimiter({ limit: 2, windowMs: 1000, store, ...clock })
    const starts: number[] = []
    await popup.schedule(async () => starts.push(clock.now()))
    await popup.schedule(async () => starts.push(clock.now()))
    await sidePanel.schedule(async () => starts.push(clock.now()))
    expect(starts).toEqual([0, 0, 1000])
  })

  it('keeps the queue alive after a task fails', async () => {
    const limiter = createRateLimiter({ limit: 10, windowMs: 1000, ...fakeClock() })
    await expect(limiter.schedule(() => Promise.reject(new Error('boom')))).rejects.toThrow('boom')
    await expect(limiter.schedule(async () => 'ok')).resolves.toBe('ok')
  })

  it('does not start a task whose signal aborted while queued', async () => {
    const clock = fakeClock()
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000, ...clock })
    const controller = new AbortController()
    let ran = false
    await limiter.schedule(async () => controller.abort())
    await expect(
      limiter.schedule(async () => {
        ran = true
      }, controller.signal),
    ).rejects.toThrow(/abort/i)
    expect(ran).toBe(false)
  })
})
