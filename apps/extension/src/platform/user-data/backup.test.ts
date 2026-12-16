import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import type { Alert } from '@/domain/alerts'
import { DEFAULT_HOLDINGS_SETTINGS, type HoldingsState } from '@/domain/holdings'

import { loadAlerts, saveAlerts } from './alerts-storage'
import { loadHoldings, saveHoldings } from './holdings-storage'
import { BackupError, exportBackup, parseBackup, restoreBackup, summarizeBackup } from './backup'
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from './settings-storage'
import { loadWatchlist, saveWatchlist } from './watchlist-storage'

const alert = (id: string, target: Alert['target']): Alert => ({
  id,
  target,
  conditions: [{ metric: 'price', op: 'gte', value: 1000 }],
  repeat: 'daily',
  cooldownMinutes: 10,
  enabled: true,
  muted: [],
  fired: { 'tse:2330': 5 },
  createdAt: 1,
})

const groups = [
  { id: 'default', name: '自選', items: ['tse:2330' as const, 'otc:6488' as const] },
  { id: 'g2', name: '期貨', items: ['fut:WTX&' as const] },
]

async function seed() {
  await saveSettings({ ...DEFAULT_SETTINGS, theme: 'dark', pinned: ['tse:t00'] }, DEFAULT_SETTINGS)
  await saveWatchlist(groups, [])
  await saveAlerts(
    [
      alert('a1', { kind: 'group', groupId: 'g2' }),
      alert('a2', { kind: 'instruments', ids: ['tse:2330'] }),
    ],
    [],
  )
  // Per-device state, caches and any other sync item stay out of the backup.
  await fakeBrowser.storage.local.set({ ui: { v: 1, section: 'market' } })
  await fakeBrowser.storage.sync.set({ 'someone-else': { v: 1 } })
}

const roundTrip = async (text: string) => restoreBackup(parseBackup(text))

const holding = (id: 'tse:2330' | 'tse:2317'): HoldingsState['holdings'][number] => ({
  id,
  trades: [{ date: '2026-03-02', side: 'buy', shares: 1000, price: 100, fee: 142, tax: 0 }],
})

const holdingIds = async () => (await loadHoldings()).holdings.map((h) => h.id).toSorted()

beforeEach(() => fakeBrowser.reset())

describe('backup', () => {
  it('brings back the same settings, watchlists and alerts on an empty profile', async () => {
    await seed()
    const before = {
      settings: await loadSettings(),
      groups: await loadWatchlist(),
      alerts: await loadAlerts(),
    }
    const file = JSON.stringify(await exportBackup('0.1.0', new Date('2026-12-08T03:00:00Z')))

    expect(Object.keys(JSON.parse(file).items)).not.toContain('someone-else')
    fakeBrowser.reset()
    await roundTrip(file)

    expect(await loadSettings()).toEqual(before.settings)
    expect(await loadWatchlist()).toEqual(before.groups)
    expect(await loadAlerts()).toEqual(before.alerts)
    expect(await fakeBrowser.storage.local.get(null)).toEqual({})
  })

  it('replaces what is there: groups and alerts missing from the file are removed', async () => {
    await seed()
    const file = JSON.stringify(await exportBackup('0.1.0'))
    await saveWatchlist([...groups, { id: 'g3', name: '新群組', items: [] }], groups)
    await saveAlerts(
      [...(await loadAlerts()), alert('a3', { kind: 'group', groupId: 'g3' })],
      await loadAlerts(),
    )

    await roundTrip(file)

    expect((await loadWatchlist()).map((g) => g.id)).toEqual(['default', 'g2'])
    expect((await loadAlerts()).map((a) => a.id)).toEqual(['a1', 'a2'])
  })

  it('replaces holdings only from a file that backs them up, even an empty one', async () => {
    await seed()
    const empty = { settings: DEFAULT_HOLDINGS_SETTINGS, holdings: [] }
    // Written before holdings existed: no `holdings` mark.
    const { holdings: _, ...older } = await exportBackup('0.2.0')
    // Written now with no trades recorded (cleared, or only the fee settings changed).
    const none = JSON.stringify(await exportBackup('0.3.0'))
    await saveHoldings(
      { settings: { ...DEFAULT_HOLDINGS_SETTINGS, cashDividends: 'reduce-cost' }, holdings: [] },
      empty,
    )
    const settingsOnly = JSON.stringify(await exportBackup('0.3.0'))
    await saveHoldings({ ...empty, holdings: [holding('tse:2330')] }, empty)
    const one = JSON.stringify(await exportBackup('0.3.0'))
    const two = { ...empty, holdings: [holding('tse:2330'), holding('tse:2317')] }

    await saveHoldings(two, empty)
    await roundTrip(JSON.stringify(older))
    expect(await holdingIds()).toEqual(['tse:2317', 'tse:2330'])

    await roundTrip(one)
    expect(await holdingIds()).toEqual(['tse:2330'])

    await saveHoldings(two, empty)
    await roundTrip(none)
    expect(await holdingIds()).toEqual([])

    await saveHoldings(two, empty)
    await roundTrip(settingsOnly)
    expect(await holdingIds()).toEqual([])
    expect((await loadHoldings()).settings.cashDividends).toBe('reduce-cost')
  })

  it('changes nothing when the write is refused (e.g. over the sync quota)', async () => {
    await seed()
    const file = JSON.stringify(await exportBackup('0.1.0'))
    await saveWatchlist([...groups, { id: 'g3', name: '新群組', items: [] }], groups)
    const before = await fakeBrowser.storage.sync.get(null)
    vi.spyOn(fakeBrowser.storage.sync, 'set').mockRejectedValueOnce(new Error('QUOTA_BYTES'))
    await expect(roundTrip(file)).rejects.toThrow('目前的資料沒有變動')
    expect(await fakeBrowser.storage.sync.get(null)).toEqual(before)
  })

  it('says the import is partial when removing the extra items is refused, and a retry finishes it', async () => {
    await seed()
    const file = JSON.stringify(await exportBackup('0.1.0'))
    await saveWatchlist([...groups, { id: 'g3', name: '新群組', items: [] }], groups)
    vi.spyOn(fakeBrowser.storage.sync, 'remove').mockRejectedValueOnce(new Error('MAX_WRITE'))
    await expect(roundTrip(file)).rejects.toThrow('只匯入了一部分')
    await roundTrip(file)
    expect((await loadWatchlist()).map((g) => g.id)).toEqual(['default', 'g2'])
  })

  it('refuses an alert stored under another id, which could never be deleted', () => {
    const item = { ...alert('y', { kind: 'instruments', ids: ['tse:2330'] }), v: 2 }
    const file = (key: string) =>
      JSON.stringify({
        app: 'tickside',
        format: 1,
        exportedAt: '',
        version: '',
        items: { [key]: item },
      })
    expect(() => parseBackup(file('alert.x'))).toThrow('損毀')
    expect(Object.keys(parseBackup(file('alert.y')).items)).toEqual(['alert.y'])
  })

  it('summarizes what a file would restore', async () => {
    await seed()
    expect(summarizeBackup(parseBackup(JSON.stringify(await exportBackup('0.1.0'))))).toEqual({
      settings: true,
      groups: 2,
      alerts: 2,
      holdings: 0,
    })
  })

  it('leaves other keys in the file out', async () => {
    const file = JSON.stringify({
      app: 'tickside',
      format: 1,
      exportedAt: '2026-12-08T03:00:00Z',
      version: '0.1.0',
      items: { 'alert.a': alert('a', { kind: 'instruments', ids: ['tse:2330'] }), other: { v: 1 } },
    })
    // A stored alert carries its version; this one is written as exported, `v` included.
    expect(() => parseBackup(file)).toThrow(BackupError)
    const good = file.replace('"id":"a"', '"v":2,"id":"a"')
    expect(Object.keys(parseBackup(good).items)).toEqual(['alert.a'])
  })

  describe('a file it cannot use changes nothing', () => {
    const cases: [string, string][] = [
      ['not JSON', '{'],
      [
        'another app',
        JSON.stringify({ app: 'other', format: 1, exportedAt: '', version: '', items: {} }),
      ],
      [
        'a newer format',
        JSON.stringify({ app: 'tickside', format: 2, exportedAt: '', version: '', items: {} }),
      ],
      [
        'a damaged item',
        JSON.stringify({
          app: 'tickside',
          format: 1,
          exportedAt: '',
          version: '',
          items: { settings: 'x' },
        }),
      ],
    ]
    it.each(cases)('%s', async (_, text) => {
      await seed()
      const before = await fakeBrowser.storage.sync.get(null)
      await expect(roundTrip(text)).rejects.toBeInstanceOf(BackupError)
      expect(await fakeBrowser.storage.sync.get(null)).toEqual(before)
    })

    it('says a newer file needs an update', () => {
      expect(() =>
        parseBackup(
          JSON.stringify({ app: 'tickside', format: 2, exportedAt: '', version: '', items: {} }),
        ),
      ).toThrow('較新版本')
    })
  })
})
