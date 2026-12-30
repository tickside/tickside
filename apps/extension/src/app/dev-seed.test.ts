import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { replayPosition } from '@tickside/core/compute/positions'
import { isInstrumentId } from '@tickside/core/domain/instrument'
import { METRICS } from '@/compute/alert-metrics'
import { canCombine } from '@/compute/alert-combine'
import { checkTrade } from '@/domain/holdings'

import { loadAlerts } from '@/platform/user-data/alerts-storage'
import { parseBackup, restoreBackup, summarizeBackup } from '@/platform/user-data/backup'
import { loadHoldings } from '@/platform/user-data/holdings-storage'
import { loadWatchlist } from '@/platform/user-data/watchlist-storage'

/**
 * The dev profile's seed (`pnpm seed:dev`, scripts/seed-dev.mjs) is a backup file: it must stay
 * one that this version imports whole. The load paths skip what they cannot read (ADR 0021), so
 * a seed drifting from the storage layout would load quietly short; these tests count it in.
 */
const SEED = readFileSync(resolve(import.meta.dirname, '../../scripts/dev-seed.json'), 'utf8')
const backup = parseBackup(SEED)
const summary = summarizeBackup(backup)

beforeEach(async () => {
  fakeBrowser.reset()
  await restoreBackup(backup)
})

describe('dev seed', () => {
  it('is rich enough to exercise the screens', () => {
    expect(summary.groups).toBeGreaterThanOrEqual(8)
    expect(summary.alerts).toBeGreaterThanOrEqual(10)
    expect(summary.holdings).toBeGreaterThanOrEqual(8)
  })

  it('loads every group, in order, with only valid instrument ids', async () => {
    const groups = await loadWatchlist()
    expect(groups).toHaveLength(summary.groups)
    expect(groups.flatMap((group) => group.items).filter((id) => !isInstrumentId(id))).toEqual([])
    expect(groups.some((group) => group.items.length === 0)).toBe(true)
  })

  it('loads every alert, on metrics this version knows, targeting groups that exist', async () => {
    const alerts = await loadAlerts()
    expect(alerts).toHaveLength(summary.alerts)
    const conditions = alerts.flatMap((alert) => alert.conditions)
    expect(conditions.filter((condition) => !METRICS.has(condition.metric))).toEqual([])
    expect(alerts.filter((alert) => !canCombine(alert.conditions)).map((a) => a.id)).toEqual([])
    const groupIds = new Set((await loadWatchlist()).map((group) => group.id))
    const targets = alerts.map((alert) => alert.target)
    const groupTargets = targets.flatMap((target) => (target.kind === 'group' ? [target] : []))
    expect(groupTargets.length).toBeGreaterThan(0)
    expect(groupTargets.filter((target) => !groupIds.has(target.groupId))).toEqual([])
    expect(
      targets.filter((target) => target.kind === 'instruments' && target.ids.length === 0),
    ).toEqual([])
  })

  it('loads every holding with trades the editor accepts, none selling more than held', async () => {
    const state = await loadHoldings()
    expect(state.holdings).toHaveLength(summary.holdings)
    expect(state.unreadable ?? []).toEqual([])
    for (const holding of state.holdings) {
      for (const record of holding.trades) {
        expect(() => checkTrade(record, '2026-12-21')).not.toThrow()
      }
      expect(replayPosition(holding.trades).oversold).toBeNull()
    }
    // A closed position and an open one are both there.
    const open = state.holdings.map((holding) => replayPosition(holding.trades).shares > 0)
    expect(open).toContain(true)
    expect(open).toContain(false)
  })
})
