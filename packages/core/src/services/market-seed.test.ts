import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as RateLimiterModule from '../data/http/rate-limiter'
import { resetUnknownChartSymbols } from '../data/sources/yahoo/chart'
import type { Candle } from '../domain/candle'
import type {
  AdjustmentRecord,
  DateState,
  ListingVenue,
  MarketDay,
  MarketDayStore,
  SavedState,
} from '../domain/market-day'
import { loadMarketDays } from './market-days'
import { fetchMarketHours } from './market-hours'
import { daysFromBars, seedMarketDays } from './market-seed'

// The limiter's own test covers its pace.
vi.mock('../data/http/rate-limiter', async (original) => ({
  ...(await original<typeof RateLimiterModule>()),
  createRateLimiter: () => ({
    schedule: async <T>(task: () => Promise<T>, signal?: AbortSignal) => {
      signal?.throwIfAborted()
      return task()
    },
  }),
}))

/** Trading days of the fake market; 12-17 is an unscheduled closure. */
const DATES = ['2026-12-15', '2026-12-16', '2026-12-18', '2026-12-21']
/** Closes by Yahoo symbol, one for each of `DATES`; `null`: Yahoo has no bar. */
let charts: Record<string, (number | null)[]>
/** The exchanges' own closes on their latest day, by code. */
let lists: Record<ListingVenue, Record<string, number>>
let requests: string[]
let latestList: string
/** Requests for charts that fail, counted from 1. */
let failing: (nth: number) => boolean
/** What TPEx does not give. */
let tpexDown: 'reports' | 'all' | null
/** Companies by exchange, with the day each was listed; those traded unless said otherwise. */
let since: Record<string, string>
let halted: string[]

const seconds = (date: string, time = '09:00') => Date.parse(`${date}T${time}:00+08:00`) / 1000

function answer(url: string): Response {
  const { hostname, searchParams } = new URL(url)
  if (hostname.includes('yahoo')) {
    const symbols = decodeURIComponent(url).match(/\d{4}\.TWO?/g) ?? []
    requests.push(`charts ${symbols.length}`)
    if (failing(requests.filter((r) => r.startsWith('charts')).length)) {
      return new Response('busy', { status: 503 })
    }
    return Response.json(
      symbols.flatMap((symbol) => {
        const own = charts[symbol]
        if (!own) return []
        const at = DATES.map((date) => seconds(date))
        return [
          {
            symbol,
            chart: {
              timestamp: at,
              indicators: {
                quote: [{ open: own, high: own, low: own, close: own, volume: own.map(() => 7) }],
              },
            },
          },
        ]
      }),
    )
  }
  const venue = hostname.includes('tpex') ? 'otc' : 'tse'
  if (venue === 'otc' && (tpexDown === 'all' || (tpexDown && !url.includes('t187ap03')))) {
    return new Response('', { status: 503 })
  }
  if (url.includes('t187ap03')) {
    const listed = [...Object.keys(lists[venue]), ...(venue === 'tse' ? halted : [])]
    return Response.json(
      listed.map((code) => {
        const date = (since[code] ?? '2000-01-01').replaceAll('-', '')
        return venue === 'tse'
          ? { 公司代號: code, 上市日期: date }
          : { SecuritiesCompanyCode: code, DateOfListing: date }
      }),
    )
  }
  if (searchParams.has('startDate')) {
    requests.push('events')
    return Response.json(
      venue === 'tse'
        ? { stat: '很抱歉，沒有符合條件的資料!' }
        : { stat: 'ok', tables: [{ fields: [], data: [] }] },
    )
  }
  const date = searchParams.get('date')!.replaceAll('/', '-')
  const day = date.includes('-') ? date : `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}`
  requests.push(`${venue} ${day}`)
  if (day !== latestList) {
    return venue === 'tse'
      ? Response.json({ stat: '很抱歉，沒有符合條件的資料!' })
      : Response.json({
          stat: 'ok',
          date: day.replaceAll('-', ''),
          tables: [{ fields: [], data: [] }],
        })
  }
  const rows = Object.entries(lists[venue]).map(([code, close]) => ({ code, close: String(close) }))
  return Response.json({
    stat: venue === 'tse' ? 'OK' : 'ok',
    date: day.replaceAll('-', ''),
    tables: [
      {
        fields: ['證券代號', '成交股數', '成交金額', '開盤價', '最高價', '最低價', '收盤價'],
        data: rows.map(({ code, close }) => [code, '9,000', close, close, close, close, close]),
      },
    ],
  })
}

function memoryStore() {
  const kept = {
    tse: { days: new Map<string, MarketDay>(), states: new Map<string, DateState>() },
    otc: { days: new Map<string, MarketDay>(), states: new Map<string, DateState>() },
  }
  const records: Partial<Record<ListingVenue, AdjustmentRecord>> = {}
  const store: MarketDayStore = {
    dates: async (venue) => new Map(kept[venue].states),
    days: async (venue, from, to) =>
      [...kept[venue].days.values()]
        .filter((day) => day.date >= from && day.date <= to)
        .toSorted((a, b) => (a.date < b.date ? -1 : 1)),
    saveDay: async (day, state: SavedState) => {
      kept[day.venue].days.set(day.date, day)
      kept[day.venue].states.set(day.date, state)
    },
    saveClosed: async (venue, date) => void kept[venue].states.set(date, 'closed'),
    adjustments: async (venue) => records[venue] ?? null,
    saveAdjustments: async (venue, record) => {
      records[venue] = record
    },
  }
  return { store, kept }
}

/** Monday 2026-12-21, once its volumes are final. */
const EVENING = new Date('2026-12-21T18:00:00+08:00')
const codes = (from: number, n: number) => Array.from({ length: n }, (_, i) => String(from + i))

beforeEach(() => {
  resetUnknownChartSymbols()
  requests = []
  failing = () => false
  since = {}
  halted = []
  tpexDown = null
  latestList = '2026-12-21'
  lists = {
    tse: Object.fromEntries(codes(1101, 60).map((code, i) => [code, 10 + i])),
    otc: {},
  }
  charts = Object.fromEntries(
    codes(1101, 60).map((code, i) => [`${code}.TW`, [8 + i, 9 + i, 9.5 + i, 10 + i]]),
  )
  vi.stubGlobal('fetch', async (url: string) => answer(url))
})
afterEach(() => vi.unstubAllGlobals())

const listed = (...bars: Candle[]) => ({ since: '2000-01-01', bars })
const bar = (date: string, close: number): Candle => ({
  time: seconds(date),
  open: close - 1,
  high: close + 1,
  low: close - 2,
  close,
  volume: 3,
})

describe('daysFromBars', () => {
  it('turns stocks with their days into days with their stocks, in shares', () => {
    const { days, partial } = daysFromBars(
      'tse',
      new Map([
        ['1101', listed(bar('2026-12-15', 20), bar('2026-12-16', 21))],
        ['1102', listed(bar('2026-12-16', 50))],
      ]),
      '2026-12-18',
    )
    const [first, second] = days
    expect(days).toHaveLength(2)
    expect(partial.size).toBe(0)
    expect(first).toMatchObject({ venue: 'tse', date: '2026-12-15', codes: ['1101'] })
    expect([...first!.close]).toEqual([20])
    expect(second!.codes).toEqual(['1101', '1102'])
    expect([...second!.open]).toEqual([20, 49])
    expect([...second!.high]).toEqual([22, 51])
    expect([...second!.low]).toEqual([19, 48])
    expect([...second!.volume]).toEqual([3000, 3000])
  })

  it('leaves out the end itself, and days that few of the stocks have', () => {
    const { days, partial } = daysFromBars(
      'tse',
      new Map([
        ['1101', listed(bar('2026-01-05', 1), bar('2026-12-15', 20), bar('2026-12-16', 21))],
        ['1102', listed(bar('2026-12-15', 50), bar('2026-12-16', 51))],
        ['1103', listed(bar('2026-12-15', 50))],
      ]),
      '2026-12-16',
    )
    expect(days.map(({ date }) => date)).toEqual(['2026-12-15'])
    expect([...partial]).toEqual(['2026-01-05'])
  })
})

const seed = (store: MarketDayStore, more = {}) => seedMarketDays({ store, now: EVENING, ...more })

describe('seedMarketDays', () => {
  it('saves every day at once, fifty stocks a request, ready to be used', async () => {
    const { store, kept } = memoryStore()
    await seed(store)
    expect(requests.filter((r) => r.startsWith('charts')).toSorted()).toEqual([
      'charts 10',
      'charts 50',
    ])
    const { days } = await loadMarketDays({ venue: 'tse', count: 10, store, unadjusted: true })
    expect(days.map(({ date }) => date)).toEqual(DATES)
    const row = days[0]!.codes.indexOf('1103')
    expect(days[0]!.close[row]).toBe(10)
    expect(kept.tse.states.get('2026-12-17')).toBe('closed')
    expect(kept.tse.states.get('2026-12-21')).toBe('final')
  })

  it('takes the latest day from the exchange: Yahoo may have it for some stocks only', async () => {
    for (const symbol of Object.keys(charts).slice(0, 25)) charts[symbol]![3] = null
    const { store, kept } = memoryStore()
    await seed(store)
    const latest = kept.tse.days.get('2026-12-21')!
    expect([...latest.close].some(Number.isNaN)).toBe(false)
    expect(latest.volume[0]).toBe(9000)
  })

  it('leaves a day Yahoo has for some stocks only for the exchange to tell', async () => {
    for (const symbol of Object.keys(charts).slice(0, 35)) charts[symbol]![1] = null
    const { store, kept } = memoryStore()
    await seed(store)
    expect(kept.tse.states.has('2026-12-16')).toBe(false)
    expect(kept.tse.states.get('2026-12-17')).toBe('closed')
    expect(kept.tse.states.get('2026-12-15')).toBe('final')
  })

  it('has one exchange without the other, and says what is missing', async () => {
    lists.otc = { 5483: 90 }
    charts['5483.TWO'] = [87, 88, 89, 90]
    tpexDown = 'all'
    const without = memoryStore()
    const unlisted = await seed(without.store)
    expect(Object.keys(unlisted)).toEqual(['otc'])
    expect(String(unlisted.otc)).toContain('[tpex]')
    expect(without.kept.tse.days.size).toBe(4)
    expect(without.kept.otc.states.size).toBe(0)
    // Afterwards that one alone.
    tpexDown = null
    requests = []
    expect(await seed(without.store, { venues: ['otc'] })).toEqual({})
    expect(without.kept.otc.days.size).toBe(4)
    expect(requests.toSorted()).toEqual(['charts 1', 'otc 2026-12-21'])
  })

  it('has the days before the latest of an exchange that does not give that one', async () => {
    lists.otc = { 5483: 90 }
    charts['5483.TWO'] = [87, 88, 89, 90]
    tpexDown = 'reports'
    const { store, kept } = memoryStore()
    expect(await seed(store)).toEqual({})
    expect([...kept.otc.days.keys()].toSorted()).toEqual(DATES.slice(0, 3))
    // Yahoo's may not be whole yet, and is not to pass for a day without trading.
    expect(kept.otc.states.has('2026-12-21')).toBe(false)
    expect(kept.tse.days.size).toBe(4)
  })

  it('saves nothing of an exchange that many stocks are missing of, told what traded or not', async () => {
    const otc = codes(5001, 60)
    lists.otc = Object.fromEntries(otc.map((code) => [code, 90]))
    for (const code of otc.slice(0, 40)) charts[`${code}.TWO`] = [87, 88, 89, 90]
    for (const down of [null, 'reports'] as const) {
      tpexDown = down
      const { store, kept } = memoryStore()
      const failures = await seed(store)
      expect(Object.keys(failures)).toEqual(['otc'])
      expect(String(failures.otc)).toContain('[yahoo] http: no chart for 20 stocks')
      expect(kept.otc.states.size).toBe(0)
      expect(kept.tse.days.size).toBe(4)
    }
    // A report that is empty for days tells no more than one that failed.
    tpexDown = null
    latestList = '2026-11-02'
    const { store, kept } = memoryStore()
    expect(Object.keys(await seed(store))).toEqual(['otc'])
    expect(kept.otc.states.size).toBe(0)
  })

  it('asks again for those Yahoo left out, and goes on without a few, when no report tells', async () => {
    const otc = codes(5001, 60)
    lists.otc = Object.fromEntries(otc.map((code) => [code, 90]))
    for (const code of otc) charts[`${code}.TWO`] = [87, 88, 89, 90]
    delete charts['5001.TWO']
    tpexDown = 'reports'
    let left = true
    vi.stubGlobal('fetch', async (url: string) => {
      const own = charts['5002.TWO']
      if (left && url.includes('5002.TWO')) {
        delete charts['5002.TWO']
        left = false
        const without = answer(url)
        charts['5002.TWO'] = own!
        return without
      }
      return answer(url)
    })
    const { store, kept } = memoryStore()
    expect(await seed(store)).toEqual({})
    const { codes: saved } = kept.otc.days.get('2026-12-15')!
    expect(saved).toHaveLength(59)
    expect(saved).toContain('5002')
  })

  it('stops asking for the rest once some keep failing', async () => {
    const many = codes(1101, 620)
    lists.tse = Object.fromEntries(many.map((code, i) => [code, 1 + i]))
    const waiting: AbortSignal[] = []
    vi.stubGlobal('fetch', async (url: string, { signal }: RequestInit) => {
      // The most traded, first of all.
      if (!url.includes('yahoo') || url.includes('1720.TW')) {
        if (url.includes('yahoo')) return new Response('busy', { status: 503 })
        return answer(url)
      }
      waiting.push(signal!)
      return new Promise<Response>((_, reject) => {
        signal!.addEventListener('abort', () => reject(new Error('aborted')))
      })
    })
    await expect(seed(memoryStore().store)).rejects.toThrow('503')
    expect(waiting.length).toBeGreaterThan(0)
    expect(waiting.every(({ aborted }) => aborted)).toBe(true)
  }, 15_000)

  it('stops at the day the exchange has, though Yahoo has the next', async () => {
    latestList = '2026-12-18'
    const { store, kept } = memoryStore()
    await seed(store)
    expect([...kept.tse.states.keys()].toSorted().at(-1)).toBe('2026-12-18')
  })

  it('keeps what the exchange gave before', async () => {
    const { store, kept } = memoryStore()
    const own = {
      ...daysFromBars('tse', new Map([['1101', listed(bar('2026-12-16', 77))]]), '2027').days[0]!,
    }
    await store.saveDay(own, 'final')
    await seed(store)
    expect(kept.tse.days.get('2026-12-16')).toBe(own)
  })

  it('asks again for what failed once, and saves nothing when it keeps failing', async () => {
    failing = (nth) => nth === 2
    const once = memoryStore()
    await seed(once.store)
    expect(once.kept.tse.days.get('2026-12-15')!.codes).toHaveLength(60)

    failing = (nth) => nth !== 4
    const failed = memoryStore()
    await expect(seed(failed.store)).rejects.toThrow('503')
    expect(failed.kept.tse.states.size).toBe(0)
  }, 15_000)

  it('saves nothing when Yahoo does not know stocks that trade', async () => {
    charts = Object.fromEntries(Object.entries(charts).slice(0, 50))
    const few = memoryStore()
    expect(String((await seed(few.store)).tse)).toContain('no chart for 10 stocks')
    expect(few.kept.tse.states.size).toBe(0)
  })

  it('has the history of a stock halted on the latest day', async () => {
    halted = ['2431']
    charts['2431.TW'] = [30, 31, null, null]
    const { store, kept } = memoryStore()
    await seed(store)
    const day = kept.tse.days.get('2026-12-16')!
    expect(day.close[day.codes.indexOf('2431')]).toBe(31)
    expect(kept.tse.days.get('2026-12-21')!.codes).not.toContain('2431')
  })

  it('has nothing of a stock from before it was listed', async () => {
    since['1101'] = '2026-12-18'
    const { store, kept } = memoryStore()
    await seed(store)
    expect(kept.tse.days.get('2026-12-16')!.codes).not.toContain('1101')
    expect(kept.tse.days.get('2026-12-18')!.codes).toContain('1101')
  })

  it('keeps the latest day for another look until its volumes are final', async () => {
    const { store, kept } = memoryStore()
    await seed(store, { now: new Date('2026-12-21T16:00:00+08:00') })
    expect(kept.tse.states.get('2026-12-21')).toBe('early')
    expect(kept.tse.states.get('2026-12-18')).toBe('final')
  })

  it('goes on without a few stocks that have no chart', async () => {
    delete charts['1101.TW']
    const { store, kept } = memoryStore()
    await seed(store)
    expect(kept.tse.days.get('2026-12-15')!.codes).toHaveLength(59)
  })

  it('shows the most traded first, once, while the rest comes in', async () => {
    const many = codes(1101, 620)
    lists.tse = Object.fromEntries(many.map((code, i) => [code, 1 + i]))
    charts = Object.fromEntries(many.map((code) => [`${code}.TW`, [1, 2, 3, 4]]))
    const firsts: string[][] = []
    const progress: number[] = []
    await seed(memoryStore().store, {
      onFirst: ({ tse }: { tse: MarketDay[] }) => firsts.push([...tse[0]!.codes]),
      onProgress: ({ stocks }: { stocks: number }) => progress.push(stocks),
    })
    // Turnover grows with the code here.
    expect(firsts.map((first) => first.toSorted())).toEqual([many.slice(120)])
    expect([progress[0], progress.at(-1)]).toEqual([0, 620])
  })
})

describe('fetchMarketHours', () => {
  it('has the bars of every stock as traded', async () => {
    const hours = await fetchMarketHours({ now: EVENING })
    expect(hours.bars.size).toBe(60)
    expect(hours.bars.get('tse:1101')!.map(({ close }) => close)).toEqual([8, 9, 9.5, 10])
    expect(hours.failures).toEqual({})
  })

  it('has those of one exchange without the other, and says what is missing', async () => {
    lists.otc = { 5483: 90 }
    charts['5483.TWO'] = [87, 88, 89, 90]
    tpexDown = 'all'
    const hours = await fetchMarketHours({ now: EVENING })
    expect(hours.bars.size).toBe(60)
    expect(Object.keys(hours.failures)).toEqual(['otc'])
    expect(String(hours.failures.otc)).toContain('[tpex]')
  })
})
