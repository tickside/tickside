import { readFileSync } from 'node:fs'

import { afterEach, describe, expect, it } from 'vitest'

import { setSkippedRowObserver, type SkippedRow } from '../../http/skipped-rows'
import { CMONEY_SOURCE } from './client'
import { cmoneyStateSchema, normalizeCmoneyGroups, parseCmoneyGroupsPage } from './groups'
import { readNuxtProperties } from './nuxt-state'

// Recorded 2026-12-14 17:43 Taipei, after the close (the state script of /forum/concept/C50020).
// TAIEX closed +0.58% that day.
const page = readFileSync(
  new URL('../../../../tests/fixtures/cmoney/concept-page-state.html', import.meta.url),
  'utf8',
)

describe('CMoney groups page', () => {
  const groups = parseCmoneyGroupsPage(page)
  const byId = new Map(groups.map((g) => [g.id, g]))

  it('reads every group in its family, with the prefix off the name', () => {
    const count = (kind: string) => groups.filter((g) => g.kind === kind).length
    expect([count('concept'), count('industry'), count('conglomerate')]).toEqual([157, 87, 71])
    expect(byId.get('C50020')).toMatchObject({ kind: 'concept', name: '水資源' })
    expect(byId.get('C30021')).toMatchObject({
      kind: 'industry',
      name: '電子上游-ABF',
      codes: ['3037', '3189', '8046'],
    })
    expect(groups.find((g) => g.name === '台塑')?.kind).toBe('conglomerate')
    // TDRs keep their six-digit codes.
    expect(byId.get('C12010')?.codes).toContain('910322')
  })

  it('reads the index change as ratios, and the market change that dates them', () => {
    expect(byId.get('C30021')?.change).toEqual({ day: -0.0165, week: -0.2401, month: -0.174 })
    expect(byId.get('C30021')?.marketChange).toBeCloseTo(0.0058, 6)
    // Every group with a relative change implies the same TAIEX move.
    const implied = new Set(
      groups.flatMap((g) => (g.marketChange === null ? [] : [g.marketChange.toFixed(4)])),
    )
    expect([...implied]).toEqual(['0.0058'])
  })

  it('has no index for business groups, and no week or month for new groups', () => {
    expect(groups.filter((g) => g.kind === 'conglomerate').every((g) => g.change === null)).toBe(
      true,
    )
    const partial = groups.filter((g) => g.change && g.change.week === null)
    expect(partial).toHaveLength(7)
    expect(partial.every((g) => g.change?.day !== null && g.marketChange === null)).toBe(true)
  })

  it('tells a page without groups from a changed shape', () => {
    const empty =
      '<script>window.__NUXT__=(function(){return {state:{dtno:{classStockSortDataMap:new Map([]),classStockOverviewMap:new Map([])}}}}());</script>'
    expect(() => parseCmoneyGroupsPage(empty)).toThrow(/lists no groups/)
    // The map itself changed; one group it cannot read is left out instead (ADR 0022, below).
    const changed = empty.replace('classStockSortDataMap:new Map([])', 'classStockSortDataMap:{}')
    expect(() => parseCmoneyGroupsPage(changed)).toThrow(/schema/)
  })
})

describe('a group it cannot read (ADR 0022)', () => {
  afterEach(() => setSkippedRowObserver(null))
  const keys = ['classStockSortDataMap', 'classStockOverviewMap'] as const
  /** The page's two maps as entry lists, the way `parseCmoneyGroupsPage` hands them over. */
  const entries = (key: (typeof keys)[number]) => {
    const map = readNuxtProperties(page, keys, CMONEY_SOURCE)[key]
    if (!(map instanceof Map)) throw new Error(`${key} is not a Map`)
    return [...map.entries()].map(([id, entry]): [unknown, object] => [id, Object(entry)])
  }

  it('leaves out that one group and reports it, keeping the other groups', () => {
    const seen: SkippedRow[] = []
    setSkippedRowObserver((row) => seen.push(row))
    const [first, ...rest] = entries('classStockSortDataMap')
    const broken = {
      classStockSortDataMap: [first, [first![0], { ...first![1], name: 1 }], ...rest],
      classStockOverviewMap: entries('classStockOverviewMap'),
    }
    expect(normalizeCmoneyGroups(cmoneyStateSchema.parse(broken))).toEqual(
      parseCmoneyGroupsPage(page),
    )
    expect(seen).toEqual([
      { source: 'cmoney', list: 'classStockSortDataMap', reason: expect.stringContaining('name') },
    ])
  })
})
