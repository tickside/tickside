import { readFileSync } from 'node:fs'

import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  fetchDerivativesPositioning,
  fetchOptionsStructure,
  fetchPutCallHistory,
} from './derivatives'

const raw = (name: string) =>
  readFileSync(new URL(`../../tests/fixtures/taifex/${name}`, import.meta.url))

afterEach(() => vi.unstubAllGlobals())

/** Answers TAIFEX download POSTs by path; records the form bodies. */
function stubTaifex(answers: Record<string, () => Response>) {
  const bodies: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      bodies.push(`${url.split('/').at(-1)} ${typeof init?.body === 'string' ? init.body : ''}`)
      const answer = Object.entries(answers).find(([path]) => url.endsWith(path))?.[1]
      return Promise.resolve(answer ? answer() : new Response('', { status: 404 }))
    }),
  )
  return bodies
}

describe('fetchOptionsStructure (TXO 12/04)', () => {
  it('reproduces the max pain computed independently from the same CSV', async () => {
    stubTaifex({ optDataDown: () => new Response(raw('opt-daily-txo-20261204.csv')) })
    const structure = await fetchOptionsStructure({ date: '2026-12-04' })
    // 202612F1 expires on 12/04 itself and is left out (chips-frontier §3.1).
    expect(structure?.expiries.map((e) => e.expiry)).toEqual(['202612W2', '202612'])
    expect(structure?.expiries.map((e) => e.maxPain)).toEqual([40_600, 42_000])
    expect(structure?.expiries[0]?.callWalls[0]).toEqual({ strike: 40_800, openInterest: 6061 })
  })

  it('looks back past days TAIFEX has nothing for, skipping weekends', async () => {
    const empty = raw('opt-daily-txo-20261204.csv').toString('latin1').split('\r\n')[0]!
    let calls = 0
    const bodies = stubTaifex({
      optDataDown: () =>
        ++calls === 1
          ? new Response(Buffer.from(empty, 'latin1'))
          : new Response(raw('opt-daily-txo-20261204.csv')),
    })
    // Monday 12/07 before the day's file exists: falls back to Friday 12/04.
    const structure = await fetchOptionsStructure({ now: new Date('2026-12-07T10:00:00+08:00') })
    expect(structure?.date).toBe('2026-12-04')
    expect(bodies.map((b) => /queryStartDate=([\d%F]+)/.exec(b)?.[1])).toEqual([
      '2026%2F12%2F07',
      '2026%2F12%2F04',
    ])
  })
})

describe('fetchDerivativesPositioning', () => {
  it('summarizes the futures window and keeps the options part independent', async () => {
    stubTaifex({
      futContractsDateDown: () => new Response(raw('fut-contracts-txf.csv')),
      callsAndPutsDateDown: () => new Response('<html><script>alert("DateTime error")</script>'),
    })
    const result = await fetchDerivativesPositioning({
      days: 3,
      now: new Date('2026-12-07T16:00:00+08:00'),
    })
    if (!result.futures.ok) throw new Error(result.futures.reason)
    expect(result.futures.value.days.map((d) => d.date)).toEqual([
      '2026-12-03',
      '2026-12-04',
      '2026-12-07',
    ])
    expect(result.futures.value.summary.foreign).toMatchObject({
      openNet: -96_978,
      openNetChange1: -96_978 - -103_586,
    })
    expect(result.options).toEqual({
      ok: false,
      reason: expect.stringContaining('DateTime error'),
    })
  })
})

describe('fetchPutCallHistory', () => {
  it('asks 30 days at a time, newest first, and returns the days oldest first', async () => {
    const bodies = stubTaifex({
      dlPcRatioDown: () => new Response(raw('pc-ratio-20261109-20261207.csv')),
    })
    const history = await fetchPutCallHistory({ to: '2026-12-07', days: 45 })
    const spans = bodies.map((b) =>
      [...b.matchAll(/query(?:Start|End)Date=([\d%F]+)/g)].map((m) => decodeURIComponent(m[1]!)),
    )
    // 45 days ending 12/07 start on 10/24: 11/08–12/07, then 10/24–11/07.
    expect(spans).toEqual([
      ['2026/11/08', '2026/12/07'],
      ['2026/10/24', '2026/11/07'],
    ])
    expect(history.next).toBe('2026-10-23')
    expect(history.days.at(-1)?.date).toBe('2026-12-07')
  })

  it("stops at TXO's first trading day", async () => {
    stubTaifex({ dlPcRatioDown: () => new Response(raw('pc-ratio-20261109-20261207.csv')) })
    const history = await fetchPutCallHistory({ to: '2002-01-10', days: 30 })
    expect(history.next).toBeNull()
  })
})
