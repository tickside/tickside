import { describe, expect, it, vi } from 'vitest'

import type { Alert, GroupMembers } from '@/domain/alerts'
import { TAIEX, type InstrumentId } from '@tickside/core/domain/instrument'
import { type DailyHistory } from '@tickside/core/compute/stock-features/history'
import type { Quote } from '@tickside/core/domain/quote'
import { DEFAULT_HOLDINGS_SETTINGS, type HoldingsState } from '@/domain/holdings'
import {
  EMPTY_ALERT_HISTORY,
  type AlertHistory,
  type StoredDividends,
  type StoredInstitutional,
} from '@/platform/user-data/alert-history-storage'
import type { AlertLogEntry } from '@/platform/user-data/alert-log-storage'
import { EMPTY_BACKGROUND_STATE, type BackgroundState } from '@/platform/user-data/background-state'

import { badgeText, buildBadge } from './badge'
import {
  CHIP_REQUESTS_PER_CHECK,
  refreshChips,
  refreshHistory,
  type ChipFetchers,
  type HistoryFetchers,
} from './history'
import { judgedMark } from '@/compute/alerts'

import { notificationId, runTick, targetOfNotification, type TickDeps } from './tick'

const IN_SESSION = new Date('2026-12-03T10:00:00+08:00') // Thursday, Taiwan session
const NIGHT = new Date('2026-12-06T03:00:00+08:00') // Sunday: nothing trades
const NAMES: Record<string, string> = {
  [TAIEX]: '加權指數',
  'tse:2330': '台積電',
  'tse:2317': '鴻海',
}

const quote = (id: InstrumentId, price: number, extra: Partial<Quote> = {}): Quote => ({
  id,
  name: NAMES[id] ?? id,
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

function harness(
  alerts: Alert[],
  now: () => Date,
  prices: () => Partial<Record<InstrumentId, Quote>>,
  groups: GroupMembers[] = [],
  bars: () => Partial<Record<InstrumentId, DailyHistory>> = () => ({}),
  chips: () => Partial<Record<InstrumentId, StoredInstitutional>> = () => ({}),
  holdings: HoldingsState = { settings: DEFAULT_HOLDINGS_SETTINGS, holdings: [] },
  dividends: Partial<Record<InstrumentId, StoredDividends>> = {},
) {
  let stored = alerts
  let history: AlertHistory = EMPTY_ALERT_HISTORY
  let state: BackgroundState = {
    ...EMPTY_BACKGROUND_STATE,
    holidays: { fetchedAt: now().getTime(), dates: [] },
    badge: { text: '+0.1', color: '#d01d21', title: 'tickside' },
  }
  const log: AlertLogEntry[] = []
  const deps = {
    now,
    loadAlerts: vi.fn<TickDeps['loadAlerts']>(async () => stored),
    saveAlerts: vi.fn<TickDeps['saveAlerts']>(async (next) => {
      stored = next
    }),
    loadGroups: vi.fn<TickDeps['loadGroups']>(async () => groups),
    loadState: vi.fn<TickDeps['loadState']>(async () => state),
    saveState: vi.fn<TickDeps['saveState']>(async (next) => {
      state = next
    }),
    loadTrend: vi.fn<TickDeps['loadTrend']>(async () => 'red-up'),
    canReachNasdaq: vi.fn<TickDeps['canReachNasdaq']>(async () => true),
    fetchQuotes: vi.fn<TickDeps['fetchQuotes']>(async (ids) => {
      const wanted = new Set<string>(ids)
      return Object.fromEntries(Object.entries(prices()).filter(([id]) => wanted.has(id)))
    }),
    fetchTwHolidays: vi.fn<TickDeps['fetchTwHolidays']>(async () => []),
    fetchBars: {
      daily: vi.fn<TickDeps['fetchBars']['daily']>(async (ids) => {
        const all = bars()
        return Object.fromEntries(ids.flatMap((id) => (all[id] ? [[id, all[id]]] : [])))
      }),
      intraday: vi.fn<TickDeps['fetchBars']['intraday']>(async () => ({})),
    },
    fetchChips: {
      institutional: vi.fn<TickDeps['fetchChips']['institutional']>(async (ids) => {
        const all = chips()
        return Object.fromEntries(ids.flatMap((id) => (all[id] ? [[id, all[id]]] : [])))
      }),
      margin: vi.fn<TickDeps['fetchChips']['margin']>(async () => ({})),
    },
    loadHoldings: vi.fn<TickDeps['loadHoldings']>(async () => holdings),
    fetchDividends: vi.fn<TickDeps['fetchDividends']>(async (ids) =>
      Object.fromEntries(ids.flatMap((id) => (dividends[id] ? [[id, dividends[id]]] : []))),
    ),
    loadHistory: vi.fn<TickDeps['loadHistory']>(async () => history),
    saveHistory: vi.fn<TickDeps['saveHistory']>(async (next) => {
      history = next
    }),
    clearHistory: vi.fn<TickDeps['clearHistory']>(async () => {
      history = EMPTY_ALERT_HISTORY
    }),
    notify: vi.fn<TickDeps['notify']>(async () => undefined),
    appendLog: vi.fn<TickDeps['appendLog']>(async (entries) => {
      log.push(...entries)
    }),
    setBadge: vi.fn<TickDeps['setBadge']>(async () => undefined),
  } satisfies TickDeps
  return { deps, alerts: () => stored, state: () => state, history: () => history, log }
}

const alert = (extra: Partial<Alert> = {}): Alert => ({
  id: 'a',
  target: { kind: 'instruments', ids: ['tse:2330'] },
  conditions: [{ metric: 'price', op: 'gte', value: 105 }],
  repeat: 'once',
  cooldownMinutes: 10,
  enabled: true,
  muted: [],
  fired: {},
  createdAt: 0,
  ...extra,
})

describe('runTick', () => {
  it('does no network work when no watched market is in session', async () => {
    const h = harness(
      [alert()],
      () => NIGHT,
      () => ({}),
    )
    await runTick(h.deps)
    expect(h.deps.fetchQuotes).not.toHaveBeenCalled()
    expect(h.deps.notify).not.toHaveBeenCalled()
  })

  it('notifies once, logs it with the values, and records the firing', async () => {
    const h = harness(
      [alert()],
      () => IN_SESSION,
      () => ({
        'tse:2330': quote('tse:2330', 106),
        [TAIEX]: quote(TAIEX, 99),
      }),
    )
    await runTick(h.deps)
    expect(h.deps.notify).toHaveBeenCalledOnce()
    const [id, title, message] = h.deps.notify.mock.calls[0]!
    expect(id).toBe('alert|a|tse:2330')
    expect(title).toBe('台積電 2330')
    expect(message).toContain('價格 ≥ 105')
    expect(message).toContain('現價 106')
    expect(h.alerts()[0]!.fired).toEqual({ 'tse:2330': IN_SESSION.getTime() })
    expect(h.log).toMatchObject([
      { alertId: 'a', instrumentId: 'tse:2330', name: '台積電 2330', condition: '價格 ≥ 105.0' },
    ])

    await runTick(h.deps)
    expect(h.deps.notify).toHaveBeenCalledOnce()
    // The spent target is no longer watched: only the badge instruments are fetched.
    expect(h.deps.fetchQuotes.mock.calls[1]![0]).not.toContain('tse:2330')
  })

  it('does not judge Taiwan quotes in the pre-open auction, only once the session opens', async () => {
    // Regression (2026-12-10): at 08:30 a pre-open trial price (00632R at -9.40 %) fired a
    // 跌幅 ≥ 3 % alert. Trial prices are not trades; the session's first trade is at 09:00.
    let now = new Date('2026-12-03T08:30:00+08:00')
    const h = harness(
      [alert({ conditions: [{ metric: 'change', op: 'lte', value: -0.03 }] })],
      () => now,
      () => ({ 'tse:2330': quote('tse:2330', 90.6), [TAIEX]: quote(TAIEX, 99) }),
    )
    await runTick(h.deps)
    expect(h.deps.notify).not.toHaveBeenCalled()
    expect(h.state().samples['tse:2330']).toBeUndefined()
    // The badge still follows the pre-open quotes.
    expect(h.deps.setBadge).toHaveBeenCalled()

    now = new Date('2026-12-03T09:00:30+08:00')
    await runTick(h.deps)
    expect(h.deps.notify).toHaveBeenCalledOnce()
  })

  it("lets a `rearm` alert that held at yesterday's close notify again on the new day", async () => {
    // Review 2026-12-10: pre-open quotes used to be judged and (priceless) clear the held state;
    // skipping them must not carry yesterday's state into today's session.
    let now = new Date('2026-12-02T13:29:00+08:00')
    let price = 96
    const h = harness(
      [alert({ conditions: [{ metric: 'change', op: 'lte', value: -0.03 }], repeat: 'rearm' })],
      () => now,
      () => ({ 'tse:2330': quote('tse:2330', price), [TAIEX]: quote(TAIEX, 99) }),
    )
    await runTick(h.deps)
    expect(h.deps.notify).toHaveBeenCalledTimes(1)

    now = new Date('2026-12-03T08:40:00+08:00')
    await runTick(h.deps)
    now = new Date('2026-12-03T09:00:30+08:00')
    price = 95
    await runTick(h.deps)
    expect(h.deps.notify).toHaveBeenCalledTimes(2)
  })

  it("still judges the closing auction's result after 13:30", async () => {
    const h = harness(
      [alert()],
      () => new Date('2026-12-03T13:31:00+08:00'),
      () => ({ 'tse:2330': quote('tse:2330', 106), [TAIEX]: quote(TAIEX, 99) }),
    )
    await runTick(h.deps)
    expect(h.deps.notify).toHaveBeenCalledOnce()
  })

  it('checks every member of a group and sends one notification for several', async () => {
    const groups = [{ id: 'g', name: '自選', items: ['tse:2330', 'tse:2317'] as InstrumentId[] }]
    const h = harness(
      [alert({ target: { kind: 'group', groupId: 'g' } })],
      () => IN_SESSION,
      () => ({ 'tse:2330': quote('tse:2330', 106), 'tse:2317': quote('tse:2317', 107) }),
      groups,
    )
    await runTick(h.deps)
    expect(h.deps.notify).toHaveBeenCalledOnce()
    const [id, title, message] = h.deps.notify.mock.calls[0]!
    expect(id).toBe('alert|a|*')
    expect(title).toBe('群組「自選」：2 檔符合')
    expect(message).toContain('台積電 2330、鴻海 2317')
    expect(h.log.map((entry) => entry.instrumentId)).toEqual(['tse:2330', 'tse:2317'])
    expect(Object.keys(h.alerts()[0]!.fired)).toEqual(['tse:2330', 'tse:2317'])
  })

  it('skips paused alerts and muted members', async () => {
    const h = harness(
      [alert({ id: 'p', enabled: false }), alert({ id: 'm', muted: ['tse:2330'] })],
      () => IN_SESSION,
      () => ({ 'tse:2330': quote('tse:2330', 106) }),
    )
    await runTick(h.deps)
    expect(h.deps.notify).not.toHaveBeenCalled()
  })

  it('repeats a `rearm` alert only after the price leaves and comes back', async () => {
    let price = 106
    let now = IN_SESSION
    const h = harness(
      [alert({ repeat: 'rearm', cooldownMinutes: 1 })],
      () => now,
      () => ({
        'tse:2330': quote('tse:2330', price),
      }),
    )
    const tick = async (p: number, minutes: number) => {
      price = p
      now = new Date(IN_SESSION.getTime() + minutes * 60_000)
      await runTick(h.deps)
    }
    await tick(106, 0)
    await tick(107, 2) // still above: no repeat
    await tick(104, 3) // left
    await tick(106, 4) // back: notifies again
    expect(h.deps.notify).toHaveBeenCalledTimes(2)
  })

  it('detects a limit-up opening across two checks from the stored samples', async () => {
    let price = 110
    let now = IN_SESSION
    const h = harness(
      [alert({ conditions: [{ metric: 'limit-up-opened', op: 'true' }] })],
      () => now,
      () => ({ 'tse:2330': quote('tse:2330', price) }),
    )
    await runTick(h.deps)
    expect(h.deps.notify).not.toHaveBeenCalled()
    expect(h.state().samples['tse:2330']).toHaveLength(1)
    price = 109.5
    now = new Date(IN_SESSION.getTime() + 30_000)
    await runTick(h.deps)
    expect(h.deps.notify).toHaveBeenCalledOnce()
  })

  it('does not read the watchlist unless a group alert needs it', async () => {
    const h = harness(
      [alert()],
      () => IN_SESSION,
      () => ({}),
    )
    await runTick(h.deps)
    expect(h.deps.loadGroups).not.toHaveBeenCalled()
  })

  it('fetches the badge quotes once outside the session when no badge was ever shown', async () => {
    const h = harness(
      [],
      () => NIGHT,
      () => ({ [TAIEX]: quote(TAIEX, 101) }),
    )
    await runTick(h.deps) // a badge exists from before: nothing to do at night
    expect(h.deps.fetchQuotes).not.toHaveBeenCalled()
    await h.deps.saveState({ ...h.state(), badge: null })
    await runTick(h.deps)
    expect(h.deps.fetchQuotes).toHaveBeenCalledOnce()
    expect(h.state().badge?.text).toBe('+1.0')
  })

  it('updates the badge from TAIEX', async () => {
    const h = harness(
      [],
      () => IN_SESSION,
      () => ({ [TAIEX]: quote(TAIEX, 97.4) }),
    )
    await runTick(h.deps)
    expect(h.deps.setBadge).toHaveBeenCalledWith(
      expect.objectContaining({ text: '-2.6', color: '#0a7e3a' }),
    )
  })
})

const lossAlert = (threshold: number) =>
  alert({ conditions: [{ metric: 'holding-return', op: 'lte', value: threshold }] })
const at85 = () => ({ 'tse:2330': quote('tse:2330', 85), [TAIEX]: quote(TAIEX, 99) })

describe('runTick with holding conditions (ADR 0020)', () => {
  // 1000 shares at 100 (fee 142), then a 1 NT$ stock dividend: 1100 shares costing 100,142.
  const holdings: HoldingsState = {
    settings: DEFAULT_HOLDINGS_SETTINGS,
    holdings: [
      {
        id: 'tse:2330',
        trades: [{ date: '2026-11-02', side: 'buy', shares: 1000, price: 100, fee: 142, tax: 0 }],
      },
    ],
  }
  const dividends = {
    'tse:2330': [{ cash: null, stock: { amount: 1, exDate: '2026-11-20', payDate: null } }],
  }

  it('judges the return with the stock dividend shares: −7.05 %, not −15.5 %', async () => {
    // 93,500 − fee 141 (121 on the lot, the odd-lot minimum 20 on 100 shares) − tax 280 −
    // 100,142 = −7,063 on 100,142. Without the payout (1000
    // shares) it would be −15.5 % and the −10 % stop would fire.
    const quiet = harness(
      [lossAlert(-0.1)],
      () => IN_SESSION,
      at85,
      [],
      undefined,
      undefined,
      holdings,
      dividends,
    )
    await runTick(quiet.deps)
    expect(quiet.deps.notify).not.toHaveBeenCalled()
    expect(quiet.deps.fetchDividends).toHaveBeenCalledWith(['tse:2330'])

    const h = harness(
      [lossAlert(-0.05)],
      () => IN_SESSION,
      at85,
      [],
      undefined,
      undefined,
      holdings,
      dividends,
    )
    await runTick(h.deps)
    expect(h.deps.notify).toHaveBeenCalledOnce()
    expect(h.deps.notify.mock.calls[0]![2]).toContain('持有報酬 −7.05%')
  })

  it('does not judge while the payouts are missing: they could only understate the return', async () => {
    // Without the stock dividend the return reads −15.5 %; the −5 % stop must not fire on it.
    const h = harness(
      [lossAlert(-0.05)],
      () => IN_SESSION,
      at85,
      [],
      undefined,
      undefined,
      holdings,
      {},
    )
    await runTick(h.deps)
    expect(h.deps.fetchDividends).toHaveBeenCalledOnce()
    expect(h.deps.notify).not.toHaveBeenCalled()
  })

  it("fetches payouts only for a group alert's members that are held", async () => {
    const h = harness(
      [
        alert({
          target: { kind: 'group', groupId: 'g' },
          conditions: [{ metric: 'holding-return', op: 'lte', value: -0.5 }],
        }),
      ],
      () => IN_SESSION,
      () => ({ ...at85(), 'tse:2317': quote('tse:2317', 100) }),
      [{ id: 'g', name: '持股', items: ['tse:2330', 'tse:2317'] }],
      undefined,
      undefined,
      holdings,
      dividends,
    )
    await runTick(h.deps)
    expect(h.deps.loadHoldings).toHaveBeenCalledWith(['tse:2330', 'tse:2317'])
    expect(h.deps.fetchDividends).toHaveBeenCalledWith(['tse:2330'])
  })

  it('fetches the payouts once a day, not every check', async () => {
    const h = harness(
      [lossAlert(-0.5)],
      () => IN_SESSION,
      at85,
      [],
      undefined,
      undefined,
      holdings,
      dividends,
    )
    await runTick(h.deps)
    await runTick(h.deps)
    expect(h.deps.fetchDividends).toHaveBeenCalledOnce()
    expect(h.history().dividends['tse:2330']?.data).toEqual(dividends['tse:2330'])
  })

  it('never fires on a position that is not held, or whose trades do not add up', async () => {
    const none = harness([lossAlert(-0.05)], () => IN_SESSION, at85)
    await runTick(none.deps)
    expect(none.deps.notify).not.toHaveBeenCalled()

    // Selling the dividend shares needs the payouts: without them the history looks oversold
    // and the closed position must not look open.
    const sold: HoldingsState = {
      ...holdings,
      holdings: [
        {
          id: 'tse:2330',
          trades: [
            ...holdings.holdings[0]!.trades,
            { date: '2026-11-25', side: 'sell', shares: 1100, price: 90, fee: 141, tax: 297 },
          ],
        },
      ],
    }
    const flat = harness(
      [lossAlert(-0.05)],
      () => IN_SESSION,
      at85,
      [],
      undefined,
      undefined,
      sold,
      {},
    )
    await runTick(flat.deps)
    expect(flat.deps.notify).not.toHaveBeenCalled()
  })

  it('reads no holdings and fetches no payouts without a holding alert', async () => {
    const h = harness([alert()], () => IN_SESSION, at85)
    await runTick(h.deps)
    expect(h.deps.loadHoldings).not.toHaveBeenCalled()
    expect(h.deps.fetchDividends).not.toHaveBeenCalled()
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
  it('round-trip where a click goes', () => {
    expect(targetOfNotification(notificationId('a1', 'tse:2330'))).toBe('tse:2330')
    expect(targetOfNotification(notificationId('a1', null))).toBe('alerts')
    expect(targetOfNotification('other')).toBeNull()
  })
})

/** Daily bars dated on the weekdays before 2026-12-03, oldest first, all closing at `close`. */
function dailyBars(count: number, close: number): DailyHistory {
  const date: string[] = []
  for (let t = Date.parse('2026-12-02'); date.length < count; t -= 86_400_000) {
    const day = new Date(t).getUTCDay()
    if (day !== 0 && day !== 6) date.unshift(new Date(t).toISOString().slice(0, 10))
  }
  const same = date.map(() => close)
  return { date, high: same, low: same, close: same, volume: same, rescales: [] }
}

describe('runTick with K-line conditions', () => {
  // Above the 5-day average: four days at 100 and today's 104 average 100.8.
  const aboveMa = alert({
    conditions: [{ metric: 'ma-gap', op: 'gte', value: 0, params: { days: 5 } }],
  })
  const bars = { 'tse:2330': dailyBars(30, 100) }

  it('fetches daily bars once for the day and fires on them', async () => {
    const h = harness(
      [aboveMa],
      () => IN_SESSION,
      () => ({ 'tse:2330': quote('tse:2330', 104, { time: IN_SESSION.getTime() }) }),
      [],
      () => bars,
    )
    await runTick(h.deps)
    expect(h.deps.notify).toHaveBeenCalledOnce()
    expect(h.deps.fetchBars.daily).toHaveBeenCalledWith(['tse:2330'])
    expect(h.state().history).toBe(true)
    await runTick(h.deps)
    expect(h.deps.fetchBars.daily).toHaveBeenCalledOnce()
  })

  it('reads and fetches nothing for quote-only alerts', async () => {
    const h = harness(
      [alert()],
      () => IN_SESSION,
      () => ({ 'tse:2330': quote('tse:2330', 106) }),
    )
    await runTick(h.deps)
    expect(h.deps.fetchBars.daily).not.toHaveBeenCalled()
    expect(h.deps.loadHistory).not.toHaveBeenCalled()
    expect(h.state().history).toBe(false)
  })

  it('removes the stored history once the last K-line alert is gone', async () => {
    const h = harness(
      [aboveMa],
      () => IN_SESSION,
      () => ({ 'tse:2330': quote('tse:2330', 99, { time: IN_SESSION.getTime() }) }),
      [],
      () => bars,
    )
    await runTick(h.deps)
    expect(Object.keys(h.history().daily)).toEqual(['tse:2330'])
    await h.deps.saveAlerts([alert()], h.alerts())
    await runTick(h.deps)
    expect(h.deps.clearHistory).toHaveBeenCalledOnce()
    expect(h.state().history).toBe(false)
  })

  it('does not hold without bars, and asks again only after ten minutes', async () => {
    let now = IN_SESSION
    let available = false
    const h = harness(
      [aboveMa],
      () => now,
      () => ({ 'tse:2330': quote('tse:2330', 104, { time: now.getTime() }) }),
      [],
      () => (available ? bars : {}),
    )
    await runTick(h.deps)
    expect(h.deps.notify).not.toHaveBeenCalled()
    available = true
    now = new Date(IN_SESSION.getTime() + 5 * 60_000)
    await runTick(h.deps)
    expect(h.deps.fetchBars.daily).toHaveBeenCalledOnce()
    now = new Date(IN_SESSION.getTime() + 10 * 60_000)
    await runTick(h.deps)
    expect(h.deps.fetchBars.daily).toHaveBeenCalledTimes(2)
    expect(h.deps.notify).toHaveBeenCalledOnce()
  })
  it('keeps the bars through a tick without quotes, instead of fetching them again', async () => {
    let quotes = true
    const h = harness(
      [aboveMa],
      () => IN_SESSION,
      () => (quotes ? { 'tse:2330': quote('tse:2330', 99, { time: IN_SESSION.getTime() }) } : {}),
      [],
      () => bars,
    )
    await runTick(h.deps)
    quotes = false
    await runTick(h.deps)
    quotes = true
    await runTick(h.deps)
    expect(h.deps.fetchBars.daily).toHaveBeenCalledOnce()
    expect(h.deps.clearHistory).not.toHaveBeenCalled()
  })

  it('does not take a quote left from the day before as today', async () => {
    const yesterday = IN_SESSION.getTime() - 24 * 3_600_000
    const h = harness(
      [aboveMa],
      () => IN_SESSION,
      () => ({ 'tse:2330': quote('tse:2330', 104, { time: yesterday }) }),
      [],
      () => bars,
    )
    await runTick(h.deps)
    expect(h.deps.notify).not.toHaveBeenCalled()
  })
})

describe('refreshHistory', () => {
  const intraday = vi.fn<HistoryFetchers['intraday']>(async () => ({}))
  const daily = vi.fn<HistoryFetchers['daily']>(async (ids) =>
    Object.fromEntries(ids.map((id) => [id, dailyBars(30, 100)])),
  )
  const monday = new Date('2026-12-07T10:00:00+08:00')
  const tuesday = new Date('2026-12-08T10:00:00+08:00')

  it('fetches again on the next market day and drops instruments no longer needed', async () => {
    const first = await refreshHistory(
      EMPTY_ALERT_HISTORY,
      { daily: ['tse:2330', 'tse:2317'], intraday: [] },
      new Set(['tse:2330', 'tse:2317']),
      monday,
      { daily, intraday },
    )
    expect(first.changed).toBe(true)
    const same = await refreshHistory(
      first.history,
      { daily: ['tse:2330'], intraday: [] },
      new Set(['tse:2330', 'tse:2317']),
      monday,
      { daily, intraday },
    )
    expect(Object.keys(same.history.daily)).toEqual(['tse:2330'])
    expect(same.changed).toBe(true)
    expect(daily).toHaveBeenCalledOnce()
    const next = await refreshHistory(
      same.history,
      { daily: ['tse:2330'], intraday: [] },
      new Set(['tse:2330']),
      tuesday,
      { daily, intraday },
    )
    expect(daily).toHaveBeenLastCalledWith(['tse:2330'])
    expect(next.history.daily['tse:2330']?.day).toBe('2026-12-08')
  })

  it('fetches futures again when the night session opens the next trading day', async () => {
    const fetchFut = vi.fn<HistoryFetchers['daily']>(async (ids) =>
      Object.fromEntries(ids.map((id) => [id, dailyBars(30, 100)])),
    )
    const needs = { daily: ['fut:WTX&' as const], intraday: [] }
    const live = new Set<InstrumentId>(['fut:WTX&'])
    const day = await refreshHistory(EMPTY_ALERT_HISTORY, needs, live, monday, {
      daily: fetchFut,
      intraday,
    })
    const night = new Date('2026-12-07T15:01:00+08:00')
    const after = await refreshHistory(day.history, needs, live, night, {
      daily: fetchFut,
      intraday,
    })
    expect(fetchFut).toHaveBeenCalledTimes(2)
    expect(after.history.daily['fut:WTX&']?.day).toBe('2026-12-08')
  })

  it('keeps an entry while its market is closed, without fetching', async () => {
    const fetchAny = vi.fn<HistoryFetchers['daily']>(async () => ({}))
    const stored = {
      ...EMPTY_ALERT_HISTORY,
      daily: { 'us:AAPL': { day: '2026-12-04', at: 0, data: null } },
    }
    const kept = await refreshHistory(
      stored,
      { daily: ['us:AAPL'], intraday: [] },
      new Set(),
      tuesday,
      { daily: fetchAny, intraday },
    )
    expect(fetchAny).not.toHaveBeenCalled()
    expect(kept.history.daily['us:AAPL']).toEqual(stored.daily['us:AAPL'])
  })
})

const CHIP_DAYS = [
  '2026-11-25',
  '2026-11-26',
  '2026-11-27',
  '2026-11-30',
  '2026-12-01',
  '2026-12-02',
  '2026-12-03',
]
/** Foreign selling, then buying three days in a row, up to `last`. */
const buying = (last: string): StoredInstitutional => {
  const date = CHIP_DAYS.slice(0, CHIP_DAYS.indexOf(last) + 1).slice(-4)
  return { date, foreign: [-10, 100, 200, 300], trust: [0, 0, 0, 0] }
}
const thursday = (time: string) => new Date(`2026-12-03T${time}:00+08:00`)

describe('runTick with post-close chip conditions', () => {
  const buyStreak = alert({
    id: 'chips',
    target: { kind: 'instruments', ids: ['tse:2330', 'tse:2317'] },
    conditions: [{ metric: 'foreign-streak', op: 'gte', value: 3 }],
    repeat: 'rearm',
  })

  it('judges each instrument once per data date, at any hour, naming the date', async () => {
    let now = thursday('20:00')
    const h = harness(
      [buyStreak],
      () => now,
      () => ({}),
      [],
      undefined,
      () => ({ 'tse:2330': buying('2026-12-03'), 'tse:2317': buying('2026-12-03') }),
    )
    await runTick(h.deps)
    expect(h.deps.notify).toHaveBeenCalledOnce()
    expect(h.deps.notify.mock.calls[0]![2]).toContain('12/3 盤後')
    now = new Date(now.getTime() + 25 * 60_000)
    await runTick(h.deps)
    expect(h.deps.notify).toHaveBeenCalledOnce()
    expect(h.state().judged).toEqual({
      'chips|tse:2330': judgedMark('2026-12-03', buyStreak),
      'chips|tse:2317': judgedMark('2026-12-03', buyStreak),
    })
  })

  it('names the stock, though it is judged without a quote', async () => {
    const h = harness(
      [buyStreak],
      () => thursday('20:00'),
      () => ({ 'tse:2330': quote('tse:2330', 100), 'tse:2317': quote('tse:2317', 100) }),
      [],
      undefined,
      () => ({ 'tse:2330': buying('2026-12-03') }),
    )
    await runTick(h.deps)
    expect(h.deps.notify.mock.calls[0]![1]).toBe('台積電 2330')
    expect(h.log.map((entry) => entry.name)).toEqual(['台積電 2330'])
  })

  it('names all of several, and the ones its title leads with', async () => {
    const h = harness(
      [
        {
          ...buyStreak,
          target: { kind: 'instruments', ids: ['tse:2303', 'tse:2330', 'tse:2317'] },
        },
      ],
      () => thursday('20:00'),
      () => ({
        'tse:2303': quote('tse:2303', 50, { name: '聯電' }),
        'tse:2330': quote('tse:2330', 100),
        'tse:2317': quote('tse:2317', 100),
      }),
      [],
      undefined,
      () => ({ 'tse:2330': buying('2026-12-03'), 'tse:2317': buying('2026-12-03') }),
    )
    await runTick(h.deps)
    const [, title, message] = h.deps.notify.mock.calls[0]!
    expect(title).toBe('聯電 2303等 3 檔：2 檔符合')
    expect(message).toContain('台積電 2330、鴻海 2317')
  })

  it('asks for no names it already has the quotes of', async () => {
    const h = harness(
      [alert({ target: { kind: 'instruments', ids: ['tse:2303', 'tse:2330', 'tse:2317'] } })],
      () => IN_SESSION,
      () => ({
        'tse:2303': quote('tse:2303', 50, { name: '聯電' }),
        'tse:2330': quote('tse:2330', 106),
        'tse:2317': quote('tse:2317', 107),
      }),
    )
    await runTick(h.deps)
    expect(h.deps.notify.mock.calls[0]![1]).toBe('聯電 2303等 3 檔：2 檔符合')
    expect(h.deps.fetchQuotes).toHaveBeenCalledOnce()
  })

  it('still notifies, by code, when the names cannot be fetched', async () => {
    const h = harness(
      [buyStreak],
      () => thursday('20:00'),
      () => ({}),
      [],
      undefined,
      () => ({ 'tse:2330': buying('2026-12-03') }),
    )
    h.deps.fetchQuotes.mockImplementation(async (ids) => {
      if (ids.includes('tse:2330')) throw new Error('offline')
      return {}
    })
    await runTick(h.deps)
    expect(h.deps.notify.mock.calls[0]![1]).toBe('2330')
    expect(h.log).toHaveLength(1)
  })

  it('asks one instrument until the day is out, then the rest', async () => {
    let now = thursday('15:00')
    let published = false
    const h = harness(
      [{ ...buyStreak, repeat: 'daily' }],
      () => now,
      () => ({}),
      [],
      undefined,
      () => {
        const last = published ? '2026-12-03' : '2026-12-02'
        return { 'tse:2330': buying(last), 'tse:2317': buying(last) }
      },
    )
    // First check: neither has data yet, so both are fetched (and 12/2 is judged).
    await runTick(h.deps)
    const fetch = h.deps.fetchChips.institutional
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(h.deps.notify.mock.calls[0]![2]).toContain('12/2 盤後')
    // Before publication: one request.
    now = thursday('15:20')
    await runTick(h.deps)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(fetch.mock.calls[1]![0]).toHaveLength(1)
    // Out: the probe sees 12/3, the other is fetched too, and both are judged on it.
    published = true
    now = thursday('15:40')
    const before = h.deps.notify.mock.calls.length
    await runTick(h.deps)
    expect(fetch).toHaveBeenCalledTimes(4)
    expect(h.deps.notify.mock.calls.length).toBe(before + 1)
    expect(h.history().institutional['tse:2317']?.day).toBe('2026-12-03')
  })

  it('checks every 20 minutes, not every tick', async () => {
    let now = thursday('16:00')
    const h = harness(
      [buyStreak],
      () => now,
      () => ({}),
      [],
      undefined,
      () => ({}),
    )
    await runTick(h.deps)
    now = thursday('16:10')
    await runTick(h.deps)
    expect(h.deps.fetchChips.institutional).toHaveBeenCalledOnce()
  })

  it('leaves stale data unannounced and clears everything with the last chip alert', async () => {
    const h = harness(
      [buyStreak],
      () => thursday('20:00'),
      () => ({}),
      [],
      undefined,
      () => ({ 'tse:2330': buying('2026-11-26') }),
    )
    await runTick(h.deps)
    expect(h.deps.notify).not.toHaveBeenCalled()
    expect(h.state().history).toBe(true)
    // Nothing to tell, so no names are asked for.
    expect(h.deps.fetchQuotes).not.toHaveBeenCalledWith(expect.arrayContaining(['tse:2330']))
    await h.deps.saveAlerts([alert()], h.alerts())
    await runTick(h.deps)
    expect(h.deps.clearHistory).toHaveBeenCalledOnce()
    expect(h.state().judged).toEqual({})
  })
})

const chipsUpTo = (last: string): StoredInstitutional => ({
  date: [last],
  foreign: [1],
  trust: [0],
})

const storedChips = (days: Record<string, string>, at: number): AlertHistory => ({
  ...EMPTY_ALERT_HISTORY,
  institutional: Object.fromEntries(
    Object.entries(days).map(([id, day]) => [id, { day, at, data: chipsUpTo(day) }]),
  ),
})
const chipFetchers = (latest: Record<string, string>) => ({
  institutional: vi.fn<ChipFetchers['institutional']>(async (ids) =>
    Object.fromEntries(ids.flatMap((id) => (latest[id] ? [[id, chipsUpTo(latest[id])]] : []))),
  ),
  margin: vi.fn<ChipFetchers['margin']>(async () => ({})),
})

describe('refreshChips', () => {
  const needs = { institutional: ['tse:2330', 'tse:2317'] as InstrumentId[], margin: [] }
  const friday1500 = Date.parse('2026-12-04T15:00:00+08:00')

  it('does not let a suspended probe hold the others past the day', async () => {
    // Friday: 2330 suspended, so it stays on Thursday; the probe kept 2317 waiting all evening.
    const history = storedChips({ 'tse:2330': '2026-12-03', 'tse:2317': '2026-12-03' }, friday1500)
    const f = chipFetchers({ 'tse:2330': '2026-12-03', 'tse:2317': '2026-12-04' })
    const saturday = new Date('2026-12-05T10:00:00+08:00')
    const result = await refreshChips(history, needs, saturday, new Set(), f)
    expect(result.history.institutional['tse:2317']?.day).toBe('2026-12-04')
    // Asked once since overdue; after that only the probe, one request a check.
    f.institutional.mockClear()
    await refreshChips(
      result.history,
      needs,
      new Date(saturday.getTime() + 20 * 60_000),
      new Set(),
      f,
    )
    expect(f.institutional.mock.calls.flatMap(([ids]) => ids)).toEqual(['tse:2330'])
  })

  it('keeps the stored day when Yahoo answers with an older one while publishing', async () => {
    // Wednesday evening, Tuesday stored; Yahoo serves Monday again for a few minutes (2026-12-09).
    const history = storedChips(
      { 'tse:2330': '2026-12-08', 'tse:2317': '2026-12-08' },
      Date.parse('2026-12-09T10:00:00+08:00'),
    )
    const f = chipFetchers({ 'tse:2330': '2026-12-07', 'tse:2317': '2026-12-07' })
    const result = await refreshChips(
      history,
      needs,
      new Date('2026-12-09T18:00:00+08:00'),
      new Set(),
      f,
    )
    expect(f.institutional).toHaveBeenCalled()
    expect(result.history.institutional['tse:2330']).toMatchObject({
      day: '2026-12-08',
      data: chipsUpTo('2026-12-08'),
    })
  })

  it('spends at most the budget of a check and says more is left', async () => {
    const many = Array.from(
      { length: CHIP_REQUESTS_PER_CHECK + 5 },
      (_, i) => `tse:${1000 + i}` as InstrumentId,
    )
    const f = chipFetchers(Object.fromEntries(many.map((id) => [id, '2026-12-03'])))
    const result = await refreshChips(
      EMPTY_ALERT_HISTORY,
      { institutional: many, margin: [] },
      new Date('2026-12-03T20:00:00+08:00'),
      new Set(),
      f,
    )
    expect(f.institutional.mock.calls[0]![0]).toHaveLength(CHIP_REQUESTS_PER_CHECK)
    expect(result.more).toBe(true)
    expect(Object.keys(result.history.institutional)).toHaveLength(CHIP_REQUESTS_PER_CHECK)
  })
})

describe('runTick outside the session', () => {
  it('clears the stored history once after the last K-line alert goes', async () => {
    const h = harness(
      [alert({ conditions: [{ metric: 'ma-gap', op: 'gte', value: 0, params: { days: 5 } }] })],
      () => NIGHT,
      () => ({}),
    )
    await h.deps.saveState({ ...h.state(), history: true })
    await h.deps.saveAlerts([alert()], h.alerts())
    await runTick(h.deps)
    await runTick(h.deps)
    expect(h.deps.clearHistory).toHaveBeenCalledOnce()
    expect(h.state().history).toBe(false)
  })
})

describe('runTick chip check timing', () => {
  it('checks at once when a post-close alert is added, not 20 minutes later', async () => {
    let now = thursday('16:00')
    const first = alert({ id: 'one', conditions: [{ metric: 'trust-net', op: 'gte', value: 1 }] })
    const h = harness(
      [first],
      () => now,
      () => ({}),
      [],
      undefined,
      () => ({}),
    )
    await runTick(h.deps)
    now = thursday('16:05')
    const second = alert({
      id: 'two',
      conditions: [{ metric: 'foreign-net', op: 'gte', value: 1 }],
    })
    await h.deps.saveAlerts([first, second], h.alerts())
    await runTick(h.deps)
    expect(h.deps.fetchChips.institutional).toHaveBeenCalledTimes(2)
    now = thursday('16:10')
    await runTick(h.deps)
    expect(h.deps.fetchChips.institutional).toHaveBeenCalledTimes(2)
  })
})

/** An alert on AAPL at 210 or above (US extended-hours tests). */
const usAlert = (extra: Partial<Alert> = {}) =>
  alert({
    target: { kind: 'instruments', ids: ['us:AAPL'] },
    conditions: [{ metric: 'price', op: 'gte', value: 210 }],
    ...extra,
  })

describe('runTick with US extended hours (ADR 0016)', () => {
  // Tuesday 08:00 New York, 盤前 (Taipei 21:00: no Taiwan stock session).
  const PREMARKET = new Date('2026-12-08T08:00:00-05:00')
  const close = new Date('2026-12-07T16:00:00-05:00').getTime()
  const aapl = quote('us:AAPL', 200, {
    prevClose: 198,
    time: close,
    extended: { session: '盤前', price: 212, time: PREMARKET.getTime() - 60_000, change: 12 },
  })
  it('asks for extended trades and judges an alert that includes them', async () => {
    const h = harness(
      [usAlert({ extendedHours: true })],
      () => PREMARKET,
      () => ({ 'us:AAPL': aapl }),
    )
    await runTick(h.deps)
    const [ids, options] = h.deps.fetchQuotes.mock.calls[0]!
    expect(ids).toContain('us:AAPL')
    expect(options).toEqual({ extendedHours: true })
    expect(h.deps.notify).toHaveBeenCalledOnce()
    expect(h.deps.notify.mock.calls[0]![2]).toContain('盤前 212')
    // The regular session's samples are not fed from an extended check.
    expect(h.state().samples['us:AAPL']).toBeUndefined()
  })

  it('fetches nothing for them without access to Nasdaq', async () => {
    const h = harness(
      [usAlert({ extendedHours: true })],
      () => PREMARKET,
      () => ({ 'us:AAPL': aapl }),
    )
    h.deps.canReachNasdaq.mockResolvedValue(false)
    await runTick(h.deps)
    for (const [ids] of h.deps.fetchQuotes.mock.calls) expect(ids).not.toContain('us:AAPL')
    expect(h.deps.notify).not.toHaveBeenCalled()
  })

  it('leaves US stocks alone outside the regular session without the option', async () => {
    const h = harness(
      [usAlert()],
      () => PREMARKET,
      () => ({ 'us:AAPL': aapl }),
    )
    await runTick(h.deps)
    for (const [ids, options] of h.deps.fetchQuotes.mock.calls) {
      expect(ids).not.toContain('us:AAPL')
      expect(options).toBeUndefined()
    }
    expect(h.deps.notify).not.toHaveBeenCalled()
    // Not even the permission is asked without such an alert.
    expect(h.deps.canReachNasdaq).not.toHaveBeenCalled()
  })
})
