import { readFileSync } from 'node:fs'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { taipeiDate } from '../../../domain/market'
import type * as RateLimiter from '../../http/rate-limiter'
import { fetchTaifexFuturesInstitutionalHistory } from './downloads'

// Requests are what is counted here, not TAIFEX's pace.
vi.mock('../../http/rate-limiter', async (importOriginal) => {
  const original = await importOriginal<typeof RateLimiter>()
  return {
    ...original,
    createRateLimiter: () => original.createRateLimiter({ limit: 1000, windowMs: 1000 }),
  }
})

const fixture = (name: string) =>
  readFileSync(new URL(`../../../../tests/fixtures/taifex/${name}`, import.meta.url))
// TAIFEX's answer to an end after its newest posted day (2026-12-08 10:16, end 12/08).
const refused = fixture('fut-contracts-end-after-latest.html')
const csv = fixture('fut-contracts-txf.csv')

function stubTaifex(answers: Buffer[]) {
  const ends: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init: RequestInit) => {
      ends.push(
        new URLSearchParams(typeof init.body === 'string' ? init.body : '').get('queryEndDate') ??
          '',
      )
      return Promise.resolve(new Response(new Uint8Array(answers.shift() ?? refused)))
    }),
  )
  return ends
}

const weekdayBefore = (date: string) => {
  let t = Date.parse(`${date}T00:00:00Z`) - 86_400_000
  while ([0, 6].includes(new Date(t).getUTCDay())) t -= 86_400_000
  return new Date(t).toISOString().slice(0, 10).replaceAll('-', '/')
}

afterEach(() => vi.unstubAllGlobals())

describe('institutional downloads ending after the newest posted day', () => {
  it('asks again up to the weekday before when today is not out yet', async () => {
    const today = taipeiDate(new Date())
    const ends = stubTaifex([refused, csv])
    const days = await fetchTaifexFuturesInstitutionalHistory('TXF', '2026-11-01', today)
    expect(days.length).toBeGreaterThan(0)
    expect(ends).toEqual([today.replaceAll('-', '/'), weekdayBefore(today)])
  })

  it('does not step back an old end: the same alert then means the range is out of reach', async () => {
    const ends = stubTaifex([refused, csv])
    await expect(
      fetchTaifexFuturesInstitutionalHistory('TXF', '2020-01-01', '2020-01-31'),
    ).rejects.toThrow('日期時間錯誤')
    expect(ends).toHaveLength(1)
  })
})
