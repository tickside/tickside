/**
 * Contract tests for services whose correctness rests on facts about upstream data, not only its
 * shape (the per-source contracts are in data/sources/sources.live.test.ts). Run by
 * `pnpm test:live`; a failure may be upstream drift, not a regression.
 */
import { describe, expect, it } from 'vitest'

import { taipeiDate } from '../domain/market'
import { previousTaiwanTradingDate } from '../domain/publication'
import { fetchDatedCmoneyGroups } from './cmoney-groups'
import { fetchConceptRanking } from './concept-ranking'

describe('Yahoo concept ranking by witnesses', () => {
  it('still covers every concept (rerun scripts/concept-witnesses.mjs when not)', async () => {
    const ranking = await fetchConceptRanking()
    expect(ranking.failed).toBe(0)
    expect(ranking.missing).toEqual([])
    expect(ranking.concepts).toHaveLength(101)
    expect(ranking.concepts.every((c) => c.monthChangeRatio !== null)).toBe(true)
  }, 60_000)
})

describe('CMoney groups dated by TAIEX', () => {
  it('matches the implied market move to one of the last sessions', async () => {
    const { date } = await fetchDatedCmoneyGroups()
    const today = taipeiDate(new Date())
    // Today's figures after the close, the previous session's before (data-sources §18).
    expect(date).not.toBeNull()
    expect(date! >= previousTaiwanTradingDate(today)).toBe(true)
  }, 30_000)
})
