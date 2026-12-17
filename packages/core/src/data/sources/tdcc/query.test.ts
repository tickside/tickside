import { readFileSync } from 'node:fs'

import { afterEach, describe, expect, it, vi } from 'vitest'

import type * as RateLimiter from '../../http/rate-limiter'
import { createTdccQuerySession, parseQueryPage, parseQueryResult } from './query'

// The session's pace (one request per three seconds) is not what these tests are about.
vi.mock('../../http/rate-limiter', async (importOriginal) => {
  const original = await importOriginal<typeof RateLimiter>()
  return {
    ...original,
    createRateLimiter: () => original.createRateLimiter({ limit: 1000, windowMs: 1 }),
  }
})

const fixture = (name: string) =>
  readFileSync(new URL(`../../../../tests/fixtures/tdcc/${name}`, import.meta.url), 'utf8')
const page = fixture('qry-stock-page.html')
const found = fixture('qry-stock-2330-20261127.html')
const none = fixture('qry-stock-2330-none.html')

afterEach(() => vi.unstubAllGlobals())

// Recorded 2026-12-07; SYNCHRONIZER_TOKEN values are replaced with synthetic UUIDs.
describe('parseQueryPage (recorded 2026-12-07)', () => {
  it('reads the token and the listed weeks, newest first', () => {
    const { token, dates } = parseQueryPage(page)
    expect(token).toBe('00000000-0000-4000-8000-000000000001')
    expect(dates).toHaveLength(51)
    expect(dates.slice(0, 2)).toEqual(['2026-12-04', '2026-11-27'])
  })
})

describe('parseQueryResult', () => {
  it('reads 15 levels and the total by name, skipping the adjustment row', () => {
    const { token, distribution } = parseQueryResult(found, '2330')
    expect(token).toBe('00000000-0000-4000-8000-000000000002')
    expect(distribution?.date).toBe('2026-11-27')
    expect(distribution?.levels).toHaveLength(15)
    expect(distribution?.levels[14]).toEqual({
      level: 15,
      holders: 1464,
      shares: 21_808_829_716,
      ratio: 0.8409,
    })
    expect(distribution).toMatchObject({ totalHolders: 3_381_152, totalShares: 25_932_370_067 })
  })

  it('returns no distribution, but the next token, for 查無此資料', () => {
    const { token, distribution } = parseQueryResult(none, '2330')
    expect(distribution).toBeNull()
    expect(token).toMatch(/^[\da-f-]{36}$/)
  })

  it('refuses an answer for another security', () => {
    expect(() => parseQueryResult(found, '2317')).toThrow('answer is for 2330')
  })
})

/**
 * TDCC as a stub: each GET opens a session with token `page-N` and cookie `s-N`; POSTs answer
 * from `posts` in order, each optionally setting a new cookie.
 */
function stubTdcc(posts: (string | { html: string; cookie?: string } | Error)[]) {
  const calls: { method: string; token: string | null; cookie: string | undefined }[] = []
  let opened = 0
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init: RequestInit) => {
      const method = init.method ?? 'GET'
      const headers = new Headers(init.headers)
      const body = typeof init.body === 'string' ? init.body : ''
      calls.push({
        method,
        token: new URLSearchParams(body).get('SYNCHRONIZER_TOKEN'),
        cookie: headers.get('cookie') ?? undefined,
      })
      if (method === 'GET') {
        opened++
        const html = page.replace('00000000-0000-4000-8000-000000000001', `page-${opened}`)
        return Promise.resolve(
          new Response(html, { headers: { 'set-cookie': `JSESSIONID=s-${opened}; Path=/portal` } }),
        )
      }
      const next = posts.shift() ?? none
      if (next instanceof Error) return Promise.reject(next)
      const { html, cookie } = typeof next === 'string' ? { html: next, cookie: undefined } : next
      return Promise.resolve(
        new Response(html, cookie ? { headers: { 'set-cookie': `JSESSIONID=${cookie}` } } : {}),
      )
    }),
  )
  return calls
}

describe('createTdccQuerySession', () => {
  it('opens once, carries the cookie and hands each answer’s token to the next request', async () => {
    const calls = stubTdcc([found, found])
    const session = createTdccQuerySession()
    await session.query('2330', '2026-11-27')
    await session.query('2330', '2026-11-27')
    expect(calls.map((c) => c.method)).toEqual(['GET', 'POST', 'POST'])
    expect(calls[1]).toMatchObject({ token: 'page-1', cookie: 'JSESSIONID=s-1' })
    // The second request uses the token from the first answer, not the page's.
    expect(calls[2]?.token).toBe('00000000-0000-4000-8000-000000000002')
  })

  it('keeps the cookie TDCC sets on an answer', async () => {
    const calls = stubTdcc([{ html: found, cookie: 's-renewed' }, found])
    const session = createTdccQuerySession()
    await session.query('2330', '2026-11-27')
    await session.query('2330', '2026-11-27')
    expect(calls[2]?.cookie).toBe('JSESSIONID=s-renewed')
  })

  it('retries an empty listed week of a reused, unproven session in a new one', async () => {
    const calls = stubTdcc([none, none, found])
    const session = createTdccQuerySession()
    // Opened for this query: its empty answer is real, so no retry.
    const answeredBy: number[] = []
    const record = (g: number) => answeredBy.push(g)
    expect(await session.query('2330', '2026-11-27', undefined, record)).toBeNull()
    expect(calls.map((c) => c.method)).toEqual(['GET', 'POST'])
    session.reset()
    await session.dates()
    // Reused but unproven: an empty answer gets one more try with the new session's token.
    const result = await session.query('2330', '2026-11-27', undefined, record)
    expect(result?.date).toBe('2026-11-27')
    // Each answer names the session that gave it: the first, then the third (the retry's).
    expect(answeredBy).toEqual([1, 3])
    expect(calls.slice(2).map((c) => [c.method, c.token])).toEqual([
      ['GET', null],
      ['POST', 'page-2'],
      ['GET', null],
      ['POST', 'page-3'],
    ])
  })

  it('does not retry once the session has proven itself', async () => {
    const calls = stubTdcc([found, none, none])
    const session = createTdccQuerySession()
    await session.query('2330', '2026-11-27')
    // A stock listed recently: these listed weeks are really empty; one request each.
    await session.query('2330', '2026-11-20')
    await session.query('2330', '2026-11-13')
    expect(calls.map((c) => c.method)).toEqual(['GET', 'POST', 'POST', 'POST'])
  })

  it('does not retry a date outside the list, where an empty answer is expected', async () => {
    const calls = stubTdcc([none])
    expect(await createTdccQuerySession().query('2330', '2023-09-01')).toBeNull()
    expect(calls.map((c) => c.method)).toEqual(['GET', 'POST'])
  })

  it('treats an answer dated another week as no answer for this one', async () => {
    stubTdcc([found])
    // A date outside the list, so no retry; the answer is for 11/27.
    expect(await createTdccQuerySession().query('2330', '2026-11-26')).toBeNull()
  })

  it('opens a new session after a failed request, whose token is spent', async () => {
    const calls = stubTdcc([new TypeError('network down'), found])
    const session = createTdccQuerySession()
    await expect(session.query('2330', '2026-11-27')).rejects.toThrow('network down')
    await session.query('2330', '2026-11-27')
    expect(calls.map((c) => c.method)).toEqual(['GET', 'POST', 'GET', 'POST'])
    expect(calls[3]?.token).toBe('page-2')
  })

  it('reopens an old session, which also refreshes the listed weeks', async () => {
    const calls = stubTdcc([])
    let clock = 0
    const session = createTdccQuerySession({ now: () => clock })
    await session.dates()
    clock += 9 * 60_000
    await session.dates()
    clock += 2 * 60_000
    await session.dates()
    expect(calls.map((c) => c.method)).toEqual(['GET', 'GET'])
  })
})
