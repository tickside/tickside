import { describe, expect, it } from 'vitest'

import etf from '../../../../tests/fixtures/yahoo/holder-stats-0050.json'
import stock from '../../../../tests/fixtures/yahoo/holder-stats-2330.json'
import { holderStatsSchema, normalizeHolderStats } from './holder-stats'

describe('normalizeHolderStats (recorded 2330 2024-12…2026-12 and 0050)', () => {
  const weeks = normalizeHolderStats(holderStatsSchema.parse(stock))

  it('reads the week, the major holders and the ratios as 0–1', () => {
    // Matches the TDCC CSV for 2026-12-04 (data-sources §7.1).
    expect(weeks[0]).toEqual({
      date: '2026-12-04',
      majorHolders: 1469,
      majorRatio: 0.8417,
      foreignRatio: 0.6756,
      directorRatio: 0.065,
    })
    expect(weeks.at(-1)?.date).toBe('2024-12-06')
  })

  it('keeps a week Yahoo skipped as null rather than zero', () => {
    const skipped = weeks.find((w) => w.date === '2026-07-09')
    expect(skipped).toMatchObject({ majorHolders: null, majorRatio: null })
  })

  it('has no major-holder figures for an ETF', () => {
    const [latest] = normalizeHolderStats(holderStatsSchema.parse(etf))
    expect(latest).toMatchObject({ majorHolders: null, majorRatio: null, foreignRatio: 0.0308 })
  })
})
