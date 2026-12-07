import { QueryClient } from '@tanstack/vue-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import type {
  ShareholderDistribution,
  StockInstitutionalDay,
  StockMarginDay,
} from '@tickside/core/domain/chips'
import { loadHolderSlice, saveHolderSlice } from '@/platform/user-data/holders-cache-storage'

import { holderSliceFresh, institutionalView, loadHolders, marginView } from './chips'
import { hasMarketChips, hasStockChips, hasTpexChips } from './chips-scope'

const fetchTable = vi.hoisted(() => vi.fn<() => Promise<Map<string, ShareholderDistribution>>>())
vi.mock('@tickside/core/data/sources/tdcc/distribution', () => ({
  fetchTdccDistribution: fetchTable,
}))

const week = (date: string, holders = 1469): ShareholderDistribution => ({
  date,
  levels: [{ level: 15, holders, shares: 1, ratio: 0.8417 }],
  totalHolders: 3_343_339,
  totalShares: 1,
})
/** Taipei wall-clock time. */
const taipei = (iso: string) => new Date(`${iso}+08:00`)
const HOUR = 60 * 60_000

beforeEach(() => {
  fakeBrowser.reset()
  fetchTable.mockReset()
})

describe('hasStockChips / hasMarketChips', () => {
  it('gives stocks and ETFs their own chips, TAIEX and its futures the market’s, others none', () => {
    expect(hasStockChips('tse:2330')).toBe(true)
    expect(hasStockChips('otc:6488')).toBe(true)
    expect(hasStockChips('tse:0050')).toBe(true)
    expect(hasStockChips('tse:t00')).toBe(false)
    expect(hasStockChips('fut:WTX&')).toBe(false)
    expect(hasStockChips('us:AAPL')).toBe(false)
    expect(hasMarketChips('tse:t00')).toBe(true)
    expect(hasMarketChips('fut:WTX&')).toBe(true)
    expect(hasMarketChips('otc:o00')).toBe(false)
    expect(hasTpexChips('otc:o00')).toBe(true)
    expect(hasTpexChips('tse:t00')).toBe(false)
    expect(hasTpexChips('otc:6488')).toBe(false)
  })
})

describe('holderSliceFresh', () => {
  const fetchedAt = taipei('2026-12-07T12:00:00').getTime()
  const slice = { distribution: week('2026-12-04'), fetchedAt }

  it('keeps a week until the next one could be dated, however long ago it was downloaded', () => {
    // 12/4 (Fri): the next week is dated 12/10 at the earliest (a Friday holiday).
    expect(holderSliceFresh(slice, taipei('2026-12-09T23:59:00'))).toBe(true)
  })

  it('rechecks every 12 hours once a newer week can exist', () => {
    expect(holderSliceFresh(slice, taipei('2026-12-10T08:00:00'))).toBe(false)
    const recent = { ...slice, fetchedAt: taipei('2026-12-10T08:00:00').getTime() }
    expect(holderSliceFresh(recent, new Date(recent.fetchedAt + 11 * HOUR))).toBe(true)
    expect(holderSliceFresh(recent, new Date(recent.fetchedAt + 12 * HOUR))).toBe(false)
  })
})

describe('loadHolders', () => {
  const signal = new AbortController().signal
  const now = taipei('2026-12-07T12:00:00')

  it('downloads the table once per session and keeps each shown code in storage', async () => {
    fetchTable.mockResolvedValue(
      new Map([
        ['2330', week('2026-12-04')],
        ['0050', week('2026-12-04', 99)],
      ]),
    )
    const client = new QueryClient()
    expect((await loadHolders(client, '2330', signal, now))?.levels[0]?.holders).toBe(1469)
    expect((await loadHolders(client, '0050', signal, now))?.levels[0]?.holders).toBe(99)
    expect(fetchTable).toHaveBeenCalledTimes(1)
    expect((await loadHolderSlice('2330'))?.distribution.date).toBe('2026-12-04')
    expect((await loadHolderSlice('0050'))?.distribution.levels[0]?.holders).toBe(99)
  })

  it('answers from storage while the stored week is current, without downloading', async () => {
    await saveHolderSlice('2330', { distribution: week('2026-12-04'), fetchedAt: 0 })
    const result = await loadHolders(new QueryClient(), '2330', signal, now)
    expect(result?.date).toBe('2026-12-04')
    expect(fetchTable).not.toHaveBeenCalled()
  })

  it('replaces an outdated week with the downloaded one', async () => {
    await saveHolderSlice('2330', { distribution: week('2026-11-27', 1), fetchedAt: 0 })
    fetchTable.mockResolvedValue(new Map([['2330', week('2026-12-04')]]))
    const result = await loadHolders(new QueryClient(), '2330', signal, now)
    expect(result?.date).toBe('2026-12-04')
    expect((await loadHolderSlice('2330'))?.distribution.date).toBe('2026-12-04')
  })

  it('falls back to the outdated stored week when the download fails, and fails without one', async () => {
    await saveHolderSlice('2330', { distribution: week('2026-11-27'), fetchedAt: 0 })
    fetchTable.mockRejectedValue(new Error('TDCC down'))
    expect((await loadHolders(new QueryClient(), '2330', signal, now))?.date).toBe('2026-11-27')
    await expect(loadHolders(new QueryClient(), '2317', signal, now)).rejects.toThrow('TDCC down')
  })

  it('returns null for a code TDCC does not list, and stores nothing for it', async () => {
    fetchTable.mockResolvedValue(new Map([['2330', week('2026-12-04')]]))
    expect(await loadHolders(new QueryClient(), '9999', signal, now)).toBeNull()
    expect(await loadHolderSlice('9999')).toBeNull()
  })
})

const flow = (net: number) => ({ buy: Math.max(net, 0), sell: Math.max(-net, 0), net })
const tradeDay = (date: string, net: number, foreignHolding: number | null) => ({
  date,
  foreign: flow(net),
  trust: flow(0),
  dealer: flow(0),
  total: flow(net),
  foreignHolding,
})

describe('institutionalView', () => {
  it('adds the foreign holding and its one-day change to the summary', () => {
    const days: StockInstitutionalDay[] = [
      tradeDay('2026-12-03', -10, 0.6754),
      tradeDay('2026-12-04', 5, 0.6756),
    ]
    const view = institutionalView(days)
    expect(view?.summary.foreign).toMatchObject({ net: 5, streak: 1 })
    expect(view?.foreignHolding).toBe(0.6756)
    expect(view?.foreignHoldingChange).toBeCloseTo(0.0002, 10)
  })

  it('has no change when either day lacks the holding, and no view without days', () => {
    const view = institutionalView([
      tradeDay('2026-12-03', 1, null),
      tradeDay('2026-12-04', 1, 0.5),
    ])
    expect(view?.foreignHoldingChange).toBeNull()
    expect(institutionalView([])).toBeNull()
  })

  it('falls back to the latest day that has the holding, with its date, while Yahoo fills it in', () => {
    const view = institutionalView([
      tradeDay('2026-12-03', 1, 0.6754),
      tradeDay('2026-12-04', 1, 0.6756),
      tradeDay('2026-12-07', -3972, null),
    ])
    expect(view?.summary.date).toBe('2026-12-07')
    expect(view?.foreignHolding).toBe(0.6756)
    expect(view?.foreignHoldingDate).toBe('2026-12-04')
    // The change is the holding day's over the day before it, not over a missing today.
    expect(view?.foreignHoldingChange).toBeCloseTo(0.0002, 10)
  })

  it('has no holding or date when no day has one', () => {
    const view = institutionalView([tradeDay('2026-12-04', 1, null)])
    expect(view?.foreignHolding).toBeNull()
    expect(view?.foreignHoldingDate).toBeNull()
  })
})

const marginDay = (
  date: string,
  margin: number,
  short: number,
  lending: number,
): StockMarginDay => ({
  date,
  margin: { buy: 0, sell: 0, repay: 0, balance: margin, limit: 100_000 },
  short: { buy: 0, sell: 0, repay: 0, balance: short, limit: 100_000 },
  offset: 0,
  lending: { sell: 0, repay: 0, balance: lending },
})

describe('marginView', () => {
  it('derives one-day and 20-day lending changes from the balances', () => {
    // 21 days: balances rise by one lot a day, lending by ten.
    const days = Array.from({ length: 21 }, (_, i) =>
      marginDay(`2026-11-${String(i + 1).padStart(2, '0')}`, 1000 + i, 200 - i, 5000 + 10 * i),
    )
    const view = marginView(days)
    expect(view).toMatchObject({
      marginChange1: 1,
      shortChange1: -1,
      lendingChange1: 10,
      lendingChange20: 200,
    })
    expect(view?.summary.marginChange20).toBe(20)
  })

  it('leaves changes empty with a single day', () => {
    expect(marginView([marginDay('2026-12-04', 10, 1, 0)])).toMatchObject({
      marginChange1: null,
      lendingChange20: null,
    })
  })
})
