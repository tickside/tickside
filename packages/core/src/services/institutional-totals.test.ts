import { afterEach, describe, expect, it, vi } from 'vitest'

import published from '../../tests/fixtures/tpex/insti-summary-20261204.json'
import unpublished from '../../tests/fixtures/tpex/insti-summary-unpublished.json'
import { fetchLatestInstitutionalTotals } from './institutional-totals'

afterEach(() => vi.unstubAllGlobals())

describe('fetchLatestInstitutionalTotals', () => {
  it("falls back to the previous trading day while today's totals are not out", async () => {
    const urls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        urls.push(url)
        return Promise.resolve(
          new Response(JSON.stringify(url.includes('date=') ? published : unpublished)),
        )
      }),
    )
    // Monday 12/07 at 10:00: TPEx has nothing for today yet, so Friday 12/04 is asked for.
    const totals = await fetchLatestInstitutionalTotals('tpex', {
      now: new Date('2026-12-07T10:00:00+08:00'),
    })
    expect(totals?.date).toBe('2026-12-04')
    expect(totals?.total.net).toBe(-11_091_206_853)
    expect(urls).toHaveLength(2)
    expect(urls[0]).not.toContain('date=')
    expect(urls[1]).toContain('date=2026/12/04')
  })

  it('asks once when today is out', async () => {
    const urls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        urls.push(url)
        return Promise.resolve(new Response(JSON.stringify(published)))
      }),
    )
    expect((await fetchLatestInstitutionalTotals('tpex'))?.date).toBe('2026-12-04')
    expect(urls).toHaveLength(1)
  })
})
