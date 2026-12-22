import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { loadAlerts, saveAlerts } from './alerts-storage'
import sync030 from './fixtures/sync-0.3.0.json'
import { loadHoldings, saveHoldings } from './holdings-storage'
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from './settings-storage'
import { loadWatchlist, peekWatchlist, saveWatchlist } from './watchlist-storage'

/**
 * ADR 0021: the user data in sync survives updates. The fixtures are what a version wrote; every
 * later version must read them, keep what it does not know, and leave a newer layout alone.
 * Add a fixture when a layout changes; never edit an old one.
 */
const stored = () => fakeBrowser.storage.sync.get(null)
const seed = (items: Record<string, unknown>) =>
  fakeBrowser.storage.sync.set(structuredClone(items))

describe('user data written by 0.3.0', () => {
  beforeEach(async () => {
    fakeBrowser.reset()
    await seed(sync030)
  })

  it('reads every watchlist group, in order, without seeding defaults', async () => {
    const groups = await loadWatchlist()
    expect(groups).toEqual([
      { id: 'default', name: '自選', items: ['tse:2330', 'otc:6488', 'fut:WTX&', 'us:NVDA'] },
      { id: 'e5f6a7b8', name: 'ETF', items: ['tse:0050', 'otc:00679B'] },
    ])
    expect(
      Object.keys(await stored()).filter((k) => k.startsWith('watchlist.group.')),
    ).toHaveLength(2)
  })

  it('reads the settings', async () => {
    expect(await loadSettings()).toEqual({
      theme: 'dark',
      trend: 'red-up',
      watchlistView: 'custom',
      watchlistColumns: ['price', 'change', 'volume'],
      watchlistChanges: true,
      chartOverlays: ['ma5', 'ma20'],
      chartPanes: [
        { id: 'volume', weight: 1 },
        { id: 'kd', weight: 1.5 },
      ],
      chartMainWeight: 3,
      pinned: ['tse:t00', 'fut:WTX&'],
      // Added after 0.3.0: its default.
      workMode: false,
      workMaskAmounts: true,
      workHideBadge: true,
      workAlias: true,
      workCoverAway: false,
    })
  })

  it('reads every alert with its conditions, target and state', async () => {
    const alerts = await loadAlerts()
    expect(alerts.map((alert) => alert.id)).toEqual(['f00d0001', 'f00d0002'])
    expect(alerts[0]).toMatchObject({
      target: { kind: 'instruments', ids: ['tse:2330', 'us:NVDA'] },
      conditions: [{ metric: 'price', op: 'gte', value: 1100 }],
      extendedHours: true,
      fired: { 'tse:2330': 1765850000000 },
    })
    expect(alerts[1]).toMatchObject({
      target: { kind: 'group', groupId: 'default' },
      conditions: [
        { metric: 'move', op: 'gte', value: 0.01, params: { minutes: 5 } },
        { metric: 'new-high', op: 'true' },
      ],
      repeat: 'rearm',
      enabled: false,
      muted: ['otc:6488'],
    })
  })

  it('reads the holdings, trades and adjustments alike', async () => {
    const state = await loadHoldings()
    expect(state.unreadable).toBeUndefined()
    expect(state.settings).toEqual({
      fees: { discount: 0.28, minFee: 20, minFeeOddLot: 1 },
      cashDividends: 'income',
    })
    expect(state.holdings.find((h) => h.id === 'tse:2330')?.trades).toHaveLength(2)
    expect(state.holdings.find((h) => h.id === 'tse:2317')?.trades[1]).toEqual({
      date: '2026-04-01',
      side: 'adjust',
      ratio: 0.85,
      cashPerShare: 1.5,
    })
  })
})

describe('an older version writing back what a newer one wrote', () => {
  beforeEach(() => fakeBrowser.reset())

  it('keeps top-level fields it does not know in every kind of item', async () => {
    const future = { future: { kept: true } }
    await seed({
      ...sync030,
      'watchlist.group.default': { ...sync030['watchlist.group.default'], ...future },
      settings: { ...sync030.settings, ...future },
      'alert.f00d0001': { ...sync030['alert.f00d0001'], ...future },
      holdings: { ...sync030.holdings, ...future },
      'holding.tse:2330': { ...sync030['holding.tse:2330'], ...future },
    })

    const groups = await loadWatchlist()
    await saveWatchlist(
      groups.map((g) => (g.id === 'default' ? { ...g, name: '改名' } : g)),
      groups,
    )
    const settings = await loadSettings()
    await saveSettings({ ...settings, theme: 'light' }, settings)
    const alerts = await loadAlerts()
    await saveAlerts(
      alerts.map((a) => (a.id === 'f00d0001' ? { ...a, cooldownMinutes: 5 } : a)),
      alerts,
    )
    const holdings = await loadHoldings()
    await saveHoldings(
      {
        settings: { ...holdings.settings, cashDividends: 'reduce-cost' },
        holdings: holdings.holdings.map((h) =>
          h.id === 'tse:2330' ? { ...h, trades: h.trades.slice(0, 1) } : h,
        ),
      },
      holdings,
    )

    const after = await stored()
    expect(after['watchlist.group.default']).toMatchObject({ name: '改名', ...future })
    expect(after.settings).toMatchObject({ theme: 'light', ...future })
    expect(after['alert.f00d0001']).toMatchObject({ cooldownMinutes: 5, ...future })
    expect(after.holdings).toMatchObject({ cashDividends: 'reduce-cost', ...future })
    expect(after['holding.tse:2330']).toMatchObject({
      ...future,
      trades: [{ date: '2026-03-02', side: 'buy' }],
    })
  })

  it('does not bring back a known optional field it turned off', async () => {
    await seed(sync030)
    const alerts = await loadAlerts()
    await saveAlerts(
      alerts.map((alert) => {
        const { extendedHours: _, ...off } = alert
        return off
      }),
      alerts,
    )
    expect((await stored())['alert.f00d0001']).not.toHaveProperty('extendedHours')
  })

  it('leaves an item of a newer layout alone', async () => {
    const newerSettings = { v: 2, theme: 'dark', layout: 'new' }
    await seed({ settings: newerSettings })
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS)
    await saveSettings({ ...DEFAULT_SETTINGS, trend: 'green-up' }, DEFAULT_SETTINGS)
    expect((await stored()).settings).toEqual(newerSettings)
  })

  it('skips an alert or a holding with an unknown field inside it, and never rewrites it', async () => {
    const [condition, ...conditions] = sync030['alert.f00d0002'].conditions
    const alert = {
      ...sync030['alert.f00d0002'],
      conditions: [{ ...condition, window: 'session' }, ...conditions],
    }
    const [trade, ...trades] = sync030['holding.tse:2317'].trades
    const holding = {
      ...sync030['holding.tse:2317'],
      trades: [{ ...trade, broker: '元大' }, ...trades],
    }
    await seed({ ...sync030, 'alert.f00d0002': alert, 'holding.tse:2317': holding })

    const alerts = await loadAlerts()
    expect(alerts.map((a) => a.id)).toEqual(['f00d0001'])
    await saveAlerts([], alerts)
    const holdings = await loadHoldings()
    expect(holdings.unreadable).toEqual(['tse:2317'])
    await saveHoldings({ ...holdings, holdings: [] }, holdings)

    const after = await stored()
    expect(after['alert.f00d0001']).toBeUndefined()
    expect(after['alert.f00d0002']).toEqual(alert)
    expect(after['holding.tse:2330']).toBeUndefined()
    expect(after['holding.tse:2317']).toEqual(holding)
  })

  it('keeps a setting it cannot read (a newer enum value, a nested field) when changing another', async () => {
    const settings = {
      ...sync030.settings,
      theme: 'sepia',
      chartPanes: [{ id: 'kd', weight: 1, collapsed: true }],
    }
    await seed({
      ...sync030,
      settings,
      holdings: { ...sync030.holdings, cashDividends: 'reinvest' },
    })

    const loaded = await loadSettings()
    expect(loaded).toMatchObject({
      theme: 'system',
      chartPanes: null,
      pinned: ['tse:t00', 'fut:WTX&'],
    })
    await saveSettings({ ...loaded, trend: 'green-up' }, loaded)
    const holdings = await loadHoldings()
    expect(holdings.settings.cashDividends).toBe('income')
    await saveHoldings(
      {
        ...holdings,
        settings: { ...holdings.settings, fees: { ...holdings.settings.fees, minFee: 5 } },
      },
      holdings,
    )

    const after = await stored()
    expect(after.settings).toEqual({ ...settings, trend: 'green-up' })
    expect(after.holdings).toEqual({ ...sync030.holdings, cashDividends: 'reinvest', minFee: 5 })
  })

  it('keeps a setting another computer changed after this page loaded', async () => {
    await seed(sync030)
    const loaded = await loadSettings()
    await seed({ settings: { ...sync030.settings, trend: 'green-up' } }) // another computer
    await saveSettings({ ...loaded, theme: 'light' }, loaded)
    expect((await stored()).settings).toMatchObject({ theme: 'light', trend: 'green-up' })
  })

  it("writes the user's edit without a newer version's fields when keeping them would pass 8 KB", async () => {
    const bulky = { future: 'x'.repeat(8000) }
    await seed({ ...sync030, 'alert.f00d0001': { ...sync030['alert.f00d0001'], ...bulky } })
    const alerts = await loadAlerts()
    await saveAlerts(
      alerts.map((a) => (a.id === 'f00d0001' ? { ...a, cooldownMinutes: 5 } : a)),
      alerts,
    )
    const after = (await stored())['alert.f00d0001']
    expect(after).toMatchObject({ cooldownMinutes: 5 })
    expect(after).not.toHaveProperty('future')
  })
})

describe('watchlist order', () => {
  beforeEach(() => fakeBrowser.reset())

  it('seeds one default group under a random id only when sync holds no watchlist', async () => {
    const groups = await loadWatchlist()
    expect(groups).toHaveLength(1)
    expect(groups[0]!.id).not.toBe('default')
    expect(groups[0]!.items.length).toBeGreaterThan(0)
    expect((await stored())['watchlist.index']).toEqual({ v: 1, order: [groups[0]!.id] })
  })

  it('shows groups the index misses (another computer won the race) after the listed ones', async () => {
    await seed({
      ...sync030,
      'watchlist.index': { v: 1, order: ['e5f6a7b8'] },
      'watchlist.group.0000late': { v: 1, name: '晚到', items: ['tse:2454'] },
    })
    expect((await loadWatchlist()).map((g) => g.id)).toEqual(['e5f6a7b8', '0000late', 'default'])
  })

  it('rebuilds the order from the groups when the index is missing, without seeding', async () => {
    const { 'watchlist.index': _, ...rest } = sync030
    await seed(rest)
    expect((await loadWatchlist()).map((g) => g.id)).toEqual(['default', 'e5f6a7b8'])
    expect((await stored())['watchlist.index']).toBeUndefined()
  })

  it('keeps an index of a newer layout when this version reorders', async () => {
    const newerIndex = { v: 2, order: [{ id: 'e5f6a7b8' }, { id: 'default' }] }
    await seed({ ...sync030, 'watchlist.index': newerIndex })
    const groups = await loadWatchlist()
    expect(groups.map((g) => g.id)).toEqual(['default', 'e5f6a7b8'])
    await saveWatchlist(groups.toReversed(), groups)
    expect((await stored())['watchlist.index']).toEqual(newerIndex)
  })

  it('removes a deleted group before writing the order, so a cut-short save cannot bring it back', async () => {
    await seed(sync030)
    const groups = await loadWatchlist()
    const calls: string[] = []
    const remove = fakeBrowser.storage.sync.remove.bind(fakeBrowser.storage.sync)
    const set = fakeBrowser.storage.sync.set.bind(fakeBrowser.storage.sync)
    vi.spyOn(fakeBrowser.storage.sync, 'remove').mockImplementation(async (keys) => {
      calls.push('remove')
      return remove(keys)
    })
    vi.spyOn(fakeBrowser.storage.sync, 'set').mockImplementation(async (items) => {
      calls.push('set')
      return set(items)
    })
    await saveWatchlist(groups.slice(0, 1), groups)
    expect(calls).toEqual(['remove', 'set'])
  })

  it('lets the background read without writing', async () => {
    expect(await peekWatchlist()).toEqual([])
    expect(await stored()).toEqual({})
  })
})
