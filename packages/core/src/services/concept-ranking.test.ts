import { afterEach, describe, expect, it, vi } from 'vitest'

import type * as RateLimiter from '../data/http/rate-limiter'

import { fetchYahooTopConcepts } from '../data/sources/yahoo/sectors'
import { CONCEPT_WITNESSES } from '../domain/concept-witnesses'
import { STOCK_GROUP_NAMES } from '../domain/stock-groups'

const CONCEPTS_OF: Record<string, readonly string[]> = Object.fromEntries(
  CONCEPT_WITNESSES.map((w) => [w.id, w.concepts]),
)
const WITNESS_IDS = CONCEPT_WITNESSES.map((w) => w.id as string)
import { fetchConceptRanking } from './concept-ranking'

vi.mock('../data/http/rate-limiter', async (importOriginal) => {
  const original = await importOriginal<typeof RateLimiter>()
  return {
    ...original,
    createRateLimiter: () => original.createRateLimiter({ limit: 1000, windowMs: 1000 }),
  }
})

afterEach(() => vi.unstubAllGlobals())

/** `categoryRanks;symbol=` as Yahoo answers it, each concept with a change derived from its name. */
const changeOf = (name: string) => `${((name.length % 7) - 3) / 2}%`
const reply = (names: readonly string[]) =>
  new Response(
    JSON.stringify({
      stockList: names.map((categoryName) => ({
        categoryName,
        categoryRankDay: changeOf(categoryName),
        categoryRankMonth: '-10.35%',
      })),
    }),
  )

/** The witness id a request asks for (`symbol=2330.TW` → `tse:2330`). */
function witnessOf(url: string): string {
  const symbol = decodeURIComponent(/symbol=([^;&]+)/.exec(url)![1]!)
  return symbol.endsWith('.TWO') ? `otc:${symbol.slice(0, -4)}` : `tse:${symbol.slice(0, -3)}`
}

describe('fetchConceptRanking', () => {
  it('covers every concept from the witnesses alone, best today first', async () => {
    const asked: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        asked.push(witnessOf(url))
        return reply(CONCEPTS_OF[witnessOf(url)]!)
      }),
    )
    const ranking = await fetchConceptRanking()

    expect(asked.toSorted()).toEqual(WITNESS_IDS.toSorted())
    expect(ranking.missing).toEqual([])
    expect(ranking.failed).toBe(0)
    expect(ranking.concepts.map((c) => c.group.name).toSorted()).toEqual(
      [...STOCK_GROUP_NAMES.concept].toSorted(),
    )
    const changes = ranking.concepts.map((c) => c.changeRatio!)
    expect(changes).toEqual(changes.toSorted((a, b) => b - a))
    expect(ranking.concepts[0]!.monthChangeRatio).toBeCloseTo(-0.1035)
  })

  it('lets another Yahoo request through before all the witnesses are done', async () => {
    const order: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (!url.includes('symbol=')) {
          order.push('other')
          return reply(['AI人工智慧'])
        }
        order.push('witness')
        await new Promise((resolve) => setTimeout(resolve, 2))
        return reply(CONCEPTS_OF[witnessOf(url)]!)
      }),
    )
    const ranking = fetchConceptRanking()
    // A watchlist refresh queued just after the ranking starts.
    await new Promise((resolve) => setTimeout(resolve, 5))
    await fetchYahooTopConcepts()
    await ranking

    // Yahoo's limiter is one FIFO queue: queueing all 41 at once would put it last.
    expect(order.indexOf('other')).toBeLessThan(10)
  })

  it('names the concepts it could not see, from failures and changed memberships', async () => {
    const [failing, changed] = WITNESS_IDS
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const id = witnessOf(url)
        if (id === failing) return new Response('busy', { status: 503 })
        const names = CONCEPTS_OF[id]!
        // This witness left its first concept, and joined one Yahoo does not list as a concept.
        return reply(id === changed ? [...names.slice(1), '不存在的概念'] : names)
      }),
    )
    const ranking = await fetchConceptRanking()

    const coveredElsewhere = (name: string, except: string[]) =>
      Object.entries(CONCEPTS_OF).some(
        ([id, names]) => !except.includes(id) && names.includes(name),
      )
    const expected = [
      ...CONCEPTS_OF[failing!]!.filter((n) => !coveredElsewhere(n, [failing!])),
      ...CONCEPTS_OF[changed!]!.slice(0, 1).filter(
        (n) => !coveredElsewhere(n, [changed!, failing!]),
      ),
    ]
    expect(expected.length).toBeGreaterThan(0)
    expect(ranking.missing.toSorted()).toEqual(expected.toSorted())
    expect(ranking.failed).toBe(1)
    expect(ranking.concepts.some((c) => c.group.name === '不存在的概念')).toBe(false)
  })

  it('fails when every witness fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('busy', { status: 503 })),
    )
    await expect(fetchConceptRanking()).rejects.toThrow(/503/)
  })
})
