import { QueryClient } from '@tanstack/vue-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { institutionalDays, marginDays } from './chip-days'

const asked = vi.hoisted(() => ({ institutional: 0, margin: 0 }))
vi.mock('@tickside/core/data/sources/yahoo/chips', () => ({
  fetchYahooInstitutionalHistory: async () => [{ answer: ++asked.institutional }],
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
})
