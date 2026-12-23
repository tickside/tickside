import { describe, expect, it } from 'vitest'

import { background, createRateLimiter, hurry, memoryLimiterStore, waitTime } from './rate-limiter'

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

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
/** Starts `n` tasks that end when told to; `started` lists those begun, in order. */
const startAll = async (n: number, concurrency?: number) => {
  const limiter = createRateLimiter({ limit: 10, windowMs: 1000, concurrency, ...fakeClock() })
  const started: number[] = []
  const ends: (() => void)[] = []
  const all = Array.from({ length: n }, (_, i) =>
    limiter.schedule(() => {
      started.push(i)
      return new Promise<void>((resolve) => ends.push(resolve))
    }),
  )
  await settle()
  return { started, end: async (i: number) => (ends[i]!(), await settle()), all }
}

const lanes = () => {
  const clock = fakeClock()
  const starts: string[] = []
  const limiter = createRateLimiter({ limit: 4, backgroundLimit: 2, windowMs: 1000, ...clock })
  const { signal } = new AbortController()
  return {
    starts,
    ask: (name: string, quietly = false) =>
      limiter.schedule(
        async () => starts.push(`${name} ${clock.now()}`),
        quietly ? background(signal) : signal,
      ),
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

  describe('running tasks', () => {
    it('run one at a time unless told otherwise', async () => {
      const { started, end } = await startAll(3)
      expect(started).toEqual([0])
      await end(0)
      expect(started).toEqual([0, 1])
    })

    it('run beside each other up to `concurrency`, the next as soon as any ends', async () => {
      const { started, end, all } = await startAll(5, 3)
      expect(started).toEqual([0, 1, 2])
      await end(1)
      expect(started).toEqual([0, 1, 2, 3])
      await end(0)
      await end(2)
      expect(started).toEqual([0, 1, 2, 3, 4])
      await end(3)
      await end(4)
      await expect(Promise.all(all)).resolves.toHaveLength(5)
    })
  })

  describe('background tasks', () => {
    it('go after what the user is waiting for, on a share of their own', async () => {
      const { starts, ask } = lanes()
      await Promise.all([
        ...['b1', 'b2', 'b3'].map((name) => ask(name, true)),
        ...['u1', 'u2'].map((name) => ask(name)),
      ])
      expect(starts).toEqual(['u1 0', 'u2 0', 'b1 0', 'b2 0', 'b3 1000'])
    })

    it('do not make a later click wait for their own share of the budget', async () => {
      const limiter = createRateLimiter({ limit: 4, backgroundLimit: 1, windowMs: 60_000 })
      const { signal } = new AbortController()
      const starts: string[] = []
      const quiet = background(signal)
      void limiter.schedule(async () => starts.push('b1'), quiet)
      void limiter.schedule(async () => starts.push('b2'), quiet)
      await settle()
      // The second one now waits out the minute.
      await limiter.schedule(async () => starts.push('u1'), signal)
      expect(starts).toEqual(['b1', 'u1'])
    })

    it('still get their share while the screen keeps asking', async () => {
      const clock = fakeClock()
      const limiter = createRateLimiter({ limit: 6, backgroundLimit: 2, windowMs: 1000, ...clock })
      const { signal } = new AbortController()
      const starts: number[] = []
      const quiet = Array.from({ length: 4 }, () =>
        limiter.schedule(async () => starts.push(clock.now()), background(signal)),
      )
      // Four a window, for as long as it takes: as many as leaves two.
      const busy = async () => {
        while (starts.length < 4 && clock.now() < 60_000) {
          await Promise.all(Array.from({ length: 4 }, () => limiter.schedule(async () => {})))
          await clock.sleep(1000)
        }
      }
      await busy()
      await Promise.all(quiet)
      expect(starts.at(-1)).toBeLessThan(10_000)
    })

    it('join the others once somebody waits for one', async () => {
      const limiter = createRateLimiter({ limit: 9, backgroundLimit: 1, windowMs: 60_000 })
      const { signal } = new AbortController()
      const starts: string[] = []
      const signals = ['b1', 'b2', 'b3'].map((name) => {
        const own = background(signal)
        void limiter.schedule(async () => starts.push(name), own)
        return own
      })
      await settle()
      expect(starts).toEqual(['b1'])
      hurry(signals[2]!)
      await settle()
      expect(starts).toEqual(['b1', 'b3'])
    })

    it('do not take every place with slow answers', async () => {
      const limiter = createRateLimiter({ limit: 99, windowMs: 1000, concurrency: 4 })
      const { signal } = new AbortController()
      let slow = 0
      for (let i = 0; i < 9; i++) {
        void limiter.schedule(() => (slow++, new Promise(() => {})), background(signal))
      }
      await settle()
      expect(slow).toBe(2)
      await expect(limiter.schedule(async () => 'now')).resolves.toBe('now')
    })

    it('stop with the signal they were made from', async () => {
      const controller = new AbortController()
      const limiter = createRateLimiter({ limit: 1, windowMs: 1000, ...fakeClock() })
      const signal = background(controller.signal)
      controller.abort()
      await expect(limiter.schedule(async () => 'ran', signal)).rejects.toThrow(/abort/i)
    })
  })
})
