import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import type * as Client from './client'

let client: typeof Client
beforeEach(async () => {
  vi.useFakeTimers()
  vi.resetModules()
  client = await import('./client')
})
afterEach(() => vi.useRealTimers())

it('asks no more of the host with two lanes than with one', async () => {
  const started: string[] = []
  for (const [lane, limiter] of [
    ['usual', client.twseLimiter],
    ['slow', client.twseSlowLimiter],
  ] as const) {
    for (let i = 0; i < 3; i++) void limiter.schedule(async () => started.push(lane))
  }
  await vi.advanceTimersByTimeAsync(5000)
  expect(started).toHaveLength(4)
  await vi.advanceTimersByTimeAsync(10_000)
  expect(started).toHaveLength(6)
})

it('goes on with the rest while a slow table is still to come', async () => {
  const done = vi.fn<() => void>()
  void client.twseSlowLimiter.schedule(() => new Promise(() => {}))
  void client.twseLimiter.schedule(async () => done())
  await vi.advanceTimersByTimeAsync(1000)
  expect(done).toHaveBeenCalled()
})
