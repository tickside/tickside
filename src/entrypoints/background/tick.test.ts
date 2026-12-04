import { describe, expect, it, vi } from 'vitest'

import type { Alert } from '@/domain/alerts'
import { TAIEX, type InstrumentId } from '@/domain/instrument'
import type { Quote } from '@/domain/quote'
import type { BackgroundState } from '@/platform/user-data/background-state'

import { badgeText, buildBadge } from './badge'
import { instrumentOfNotification, runTick, type TickDeps } from './tick'

const IN_SESSION = new Date('2026-12-03T10:00:00+08:00') // Thursday, Taiwan session
const NIGHT = new Date('2026-12-06T03:00:00+08:00') // Sunday: nothing trades

const quote = (id: InstrumentId, price: number, extra: Partial<Quote> = {}): Quote => ({
  id,
  name: id === TAIEX ? '加權指數' : '台積電',
  price,
  prevClose: 100,
  open: null,
  high: null,
  low: null,
  volume: null,
  limitUp: 110,
  limitDown: 90,
  bids: [],
  asks: [],
  time: 0,
  ...extra,
})

function harness(alerts: Alert[], now: Date, prices: () => Partial<Record<InstrumentId, Quote>>) {
  let stored = alerts
  let state: BackgroundState = {
    previous: {},
    holidays: { fetchedAt: now.getTime(), dates: [] },
    badge: { text: '+0.1', color: '#d01d21', title: 'tickside' },
  }
  const deps = {
    now: () => now,
    loadAlerts: vi.fn<TickDeps['loadAlerts']>(async () => stored),
    saveAlerts: vi.fn<TickDeps['saveAlerts']>(async (next) => {
      stored = next
    }),
    loadState: vi.fn<TickDeps['loadState']>(async () => state),
    saveState: vi.fn<TickDeps['saveState']>(async (next) => {
      state = next
    }),
    loadTrend: vi.fn<TickDeps['loadTrend']>(async () => 'red-up'),
    fetchQuotes: vi.fn<TickDeps['fetchQuotes']>(async (ids) => {
      const wanted = new Set<string>(ids)
      return Object.fromEntries(Object.entries(prices()).filter(([id]) => wanted.has(id)))
    }),
    fetchTwHolidays: vi.fn<TickDeps['fetchTwHolidays']>(async () => []),
    notify: vi.fn<TickDeps['notify']>(async () => undefined),
    setBadge: vi.fn<TickDeps['setBadge']>(async () => undefined),
  } satisfies TickDeps
  return { deps, alerts: () => stored, state: () => state }
}

const alert = (condition: Alert['condition'], id = 'a'): Alert => ({
  id,
  instrumentId: 'tse:2330',
  condition,
  createdAt: 0,
  firedAt: null,
})

describe('runTick', () => {
  it('does no network work when no watched market is in session', async () => {
    const h = harness([alert({ kind: 'price-above', price: 1 })], NIGHT, () => ({}))
    await runTick(h.deps)
    expect(h.deps.fetchQuotes).not.toHaveBeenCalled()
    expect(h.deps.notify).not.toHaveBeenCalled()
  })

  it('notifies once and marks the alert fired', async () => {
    const h = harness([alert({ kind: 'price-above', price: 105 })], IN_SESSION, () => ({
      'tse:2330': quote('tse:2330', 106),
      [TAIEX]: quote(TAIEX, 99),
    }))
    await runTick(h.deps)
    expect(h.deps.notify).toHaveBeenCalledOnce()
    expect(h.deps.notify.mock.calls[0]![1]).toBe('台積電 2330')
    expect(h.deps.notify.mock.calls[0]![2]).toContain('價格 ≥ 105')
    expect(h.alerts()[0]!.firedAt).toBe(IN_SESSION.getTime())

    await runTick(h.deps)
    expect(h.deps.notify).toHaveBeenCalledOnce()
    // The fired alert is no longer watched: only the badge instruments are fetched.
    expect(h.deps.fetchQuotes.mock.calls[1]![0]).not.toContain('tse:2330')
  })

  it('detects a limit-up opening across two ticks', async () => {
    let price = 110
    const h = harness([alert({ kind: 'limit-up-opened' })], IN_SESSION, () => ({
      'tse:2330': quote('tse:2330', price),
    }))
    await runTick(h.deps)
    expect(h.deps.notify).not.toHaveBeenCalled()
    expect(h.state().previous['tse:2330']).toEqual({ atLimitUp: true })
    price = 109.5
    await runTick(h.deps)
    expect(h.deps.notify).toHaveBeenCalledOnce()
  })

  it('fetches the badge quotes once outside the session when no badge was ever shown', async () => {
    const h = harness([], NIGHT, () => ({ [TAIEX]: quote(TAIEX, 101) }))
    await runTick(h.deps) // a badge exists from before: nothing to do at night
    expect(h.deps.fetchQuotes).not.toHaveBeenCalled()
    await h.deps.saveState({ ...h.state(), badge: null })
    await runTick(h.deps)
    expect(h.deps.fetchQuotes).toHaveBeenCalledOnce()
    expect(h.state().badge?.text).toBe('+1.0')
  })

  it('updates the badge from TAIEX', async () => {
    const h = harness([], IN_SESSION, () => ({ [TAIEX]: quote(TAIEX, 97.4) }))
    await runTick(h.deps)
    expect(h.deps.setBadge).toHaveBeenCalledWith(
      expect.objectContaining({ text: '-2.6', color: '#0a7e3a' }),
    )
  })
})

describe('badge', () => {
  it('fits the change into four characters', () => {
    expect(badgeText(-0.0257)).toBe('-2.6')
    expect(badgeText(0.004)).toBe('+0.4')
    expect(badgeText(0.123)).toBe('+12')
    expect(badgeText(0)).toBe('0.0')
  })

  it('swaps colours for the green-up convention', () => {
    const quotes = { [TAIEX]: quote(TAIEX, 101) }
    expect(buildBadge(quotes, 'red-up')?.color).toBe('#d01d21')
    expect(buildBadge(quotes, 'green-up')?.color).toBe('#0a7e3a')
  })
})

describe('notification ids', () => {
  it('round-trip the instrument', () => {
    expect(instrumentOfNotification('alert|a1|tse:2330')).toBe('tse:2330')
    expect(instrumentOfNotification('other')).toBeNull()
  })
})
