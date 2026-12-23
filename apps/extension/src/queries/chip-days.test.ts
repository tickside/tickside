import { QueryClient } from '@tanstack/vue-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createRateLimiter } from '@tickside/core/data/http/rate-limiter'

import { institutionalDays, marginDays } from './chip-days'

/** One background start a minute, and plenty for the rest. */
const limiter = createRateLimiter({ limit: 99, backgroundLimit: 1, windowMs: 60_000 })
const asked = vi.hoisted(() => ({ institutional: 0, margin: 0 }))
vi.mock('@tickside/core/data/sources/yahoo/chips', () => ({
  fetchYahooInstitutionalHistory: async (_id: string, _days: number, signal: AbortSignal) =>
    limiter.schedule(async () => [{ answer: ++asked.institutional }], signal),
  fetchYahooMarginHistory: async () => [{ answer: ++asked.margin }],
}))

/** A query of its own that reads the shared answer, as the tab and the tags are. */
const reader = (client: QueryClient, name: string) => () =>
  client.fetchQuery({
    queryKey: [name],
    queryFn: () => institutionalDays(client, 'tse:2330', [name]),
    staleTime: 0,
  })

describe('chip days', () => {
  beforeEach(() => {
    asked.institutional = asked.margin = 0
  })
  it('are one request for all who want them, and a new one for who has them already', async () => {
    const client = new QueryClient()
    vi.useFakeTimers()
    const [tab, tags] = [reader(client, 'tab'), reader(client, 'tags')]
    expect([await tab(), await tags()]).toEqual([[{ answer: 1 }], [{ answer: 1 }]])
    vi.advanceTimersByTime(1000)
    expect(await tab()).toEqual([{ answer: 2 }])
    // The other has not seen that one yet.
    expect(await tags()).toEqual([{ answer: 2 }])
    expect(asked.institutional).toBe(2)
    vi.useRealTimers()
  })

  it('are asked for apart by dataset and security', async () => {
    const client = new QueryClient()
    await institutionalDays(client, 'tse:2330', ['a'])
    await institutionalDays(client, 'tse:2317', ['b'])
    await marginDays(client, 'tse:2330', ['c'])
    expect(asked).toEqual({ institutional: 2, margin: 1 })
  })

  it('do not keep one who opens a stock behind the group it is queued with', async () => {
    const client = new QueryClient()
    const quietly = { unhurried: true }
    await institutionalDays(client, 'tse:1101', ['group', 1], quietly)
    const queued = institutionalDays(client, 'tse:2330', ['group', 2], quietly)
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(asked.institutional).toBe(1)
    // The same request, which now goes out at once instead of in a minute.
    await expect(institutionalDays(client, 'tse:2330', ['page'])).resolves.toEqual([{ answer: 2 }])
    await expect(queued).resolves.toEqual([{ answer: 2 }])
  })
})
