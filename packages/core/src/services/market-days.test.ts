import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as RateLimiterModule from '../data/http/rate-limiter'
import type {
  AdjustmentRecord,
  DateState,
  ListingVenue,
  MarketDay,
  MarketDayStore,
  SavedState,
} from '../domain/market-day'
import { fillAdjustments, fillMarketDays, loadMarketDays } from './market-days'

// Four requests per ten seconds is the limiter's own test; here every request goes out at once.
vi.mock('../data/http/rate-limiter', async (original) => ({
  ...(await original<typeof RateLimiterModule>()),
  createRateLimiter: () => ({
    schedule: async <T>(task: () => Promise<T>, signal?: AbortSignal) => {
      signal?.throwIfAborted()
      return task()
    },
  }),
}))

/** Requests as the exchange sees them: `day 2026-12-21`, `events 2026-12-01..2026-12-21`. */
let requests: string[]
/** Dates the fake exchange has nothing for. */
let noData: Set<string>
/** Ex-dividends the fake exchange has: code, date, last close before, reference price. */
let dividends: [code: string, date: string, before: string, reference: string][]
/** Spans of events longer than this many days time out. */
let slowBeyond: number
/** The time a request has; the fake exchange runs it out when it is slow. */
let clock: AbortController
/** Thrown by the fake exchange when it is asked for this date. */
let failOn: string | null

const iso = (compact: string) =>
  `${compact.slice(0, 4)}-${compact.slice(4, 6)}-${compact.slice(6, 8)}`

function exchange(url: string): Response {
  const query = new URL(url).searchParams
  const date = query.get('date')
  if (date === null) {
    if (url.includes('TWT49U')) {
      const [from, to] = [iso(query.get('startDate')!), iso(query.get('endDate')!)]
      requests.push(`events ${from}..${to}`)
      if (Date.parse(to) - Date.parse(from) > slowBeyond * 86_400_000) {
        clock.abort()
        throw new Error('aborted')
      }
      const rows = dividends.filter(([, on]) => on >= from && on <= to)
      if (rows.length > 0) {
        return Response.json({
          stat: 'OK',
          fields: ['資料日期', '股票代號', '除權息前收盤價', '除權息參考價'],
          data: rows.map(([code, on, before, reference]) => {
            const [year, month, day] = on.split('-')
            return [`${Number(year) - 1911}年${month}月${day}日`, code, before, reference]
          }),
        })
      }
    }
    return Response.json({ stat: '很抱歉，沒有符合條件的資料!' })
  }
  requests.push(`day ${iso(date)}`)
  if (iso(date) === failOn) return new Response('busy', { status: 503 })
  if (noData.has(iso(date))) return Response.json({ stat: '很抱歉，沒有符合條件的資料!' })
  return Response.json({
    stat: 'OK',
    date,
    tables: [
      {
        fields: ['證券代號', '成交股數', '成交金額', '開盤價', '最高價', '最低價', '收盤價'],
        data: [['2330', '1,000', '10,000', '10', '10', '10', '10']],
      },
    ],
  })
}

function memoryStore() {
  const days = new Map<string, MarketDay>()
  const states = new Map<string, SavedState>()
  const closed = new Set<string>()
  let record: AdjustmentRecord | null = null
  const store: MarketDayStore = {
    dates: async () =>
      new Map<string, DateState>([...states, ...[...closed].map((d) => [d, 'closed'] as const)]),
    days: async (_: ListingVenue, from, to) =>
      [...days.values()]
        .filter((d) => d.date >= from && d.date <= to)
        .toSorted((a, b) => (a.date < b.date ? -1 : 1)),
    saveDay: async (day, state) => {
      days.set(day.date, day)
      states.set(day.date, state)
    },
    saveClosed: async (_, date) => void closed.add(date),
    adjustments: async () => record,
    saveAdjustments: async (_, next) => {
      record = next
    },
  }
  return { store, saved: () => [...days.keys()].toSorted(), closed, record: () => record }
}

// Monday 2026-12-21, after the closes are due.
const EVENING = new Date('2026-12-21T18:00:00+08:00')
const fill = (
  store: MarketDayStore,
  count: number,
  options: { now?: Date; holidays?: Set<string> } = {},
) => fillMarketDays({ venue: 'tse', count, store, now: EVENING, ...options })
const dayRequests = () => requests.filter((r) => r.startsWith('day ')).map((r) => r.slice(4))
const eventRequests = () => requests.filter((r) => r.startsWith('events ')).map((r) => r.slice(7))
const loaded = async (store: MarketDayStore, count: number, holidays?: Set<string>) =>
  (await loadMarketDays({ venue: 'tse', count, store, holidays })).days.map((d) => d.date)

beforeEach(() => {
  requests = []
  noData = new Set()
  dividends = []
  failOn = null
  slowBeyond = Infinity
  vi.stubGlobal('fetch', async (url: string) => exchange(url))
})
afterEach(() => vi.unstubAllGlobals())

describe('fillMarketDays', () => {
  it('starts from the latest day and goes back, over weekends and holidays', async () => {
    const { store, saved } = memoryStore()
    const result = await fill(store, 4, { holidays: new Set(['2026-12-17']) })
    expect(dayRequests()).toEqual(['2026-12-21', '2026-12-18', '2026-12-16', '2026-12-15'])
    expect(saved()).toEqual(['2026-12-15', '2026-12-16', '2026-12-18', '2026-12-21'])
    expect(result).toEqual({ saved: 4, count: 4, awaiting: null, atStart: false })
  })

  it('does not ask for today before its closes are due', async () => {
    const { store } = memoryStore()
    await fill(store, 2, { now: new Date('2026-12-21T11:00:00+08:00') })
    expect(dayRequests()).toEqual(['2026-12-18', '2026-12-17'])
  })

  it('asks for nothing it has', async () => {
    const { store } = memoryStore()
    await fill(store, 3)
    requests = []
    expect(await fill(store, 3)).toMatchObject({ saved: 3 })
    expect(requests).toEqual([])
  })

  it('records an unscheduled closure once, and does not count it as a day', async () => {
    noData.add('2026-12-17')
    const { store, closed } = memoryStore()
    const result = await fill(store, 3)
    expect(result.saved).toBe(3)
    expect([...closed]).toEqual(['2026-12-17'])
    requests = []
    await fill(store, 3)
    expect(dayRequests()).toEqual([])
  })

  it('keeps asking for a latest day not out yet, rather than call it closed', async () => {
    noData.add('2026-12-21')
    const { store, closed, saved } = memoryStore()
    expect(await fill(store, 2)).toMatchObject({ saved: 2, awaiting: '2026-12-21' })
    expect(closed.size).toBe(0)

    noData.clear()
    expect(await fill(store, 2)).toMatchObject({ awaiting: null })
    expect(saved()).toContain('2026-12-21')
  })

  it('calls a held date closed only once a later day has data', async () => {
    const { store, closed } = memoryStore()
    await fill(store, 3, { now: new Date('2026-12-16T18:00:00+08:00') })
    noData.add('2026-12-17')
    await fill(store, 3, { now: new Date('2026-12-17T18:00:00+08:00') })
    expect(closed.size).toBe(0)
    await fill(store, 3, { now: new Date('2026-12-18T18:00:00+08:00') })
    expect([...closed]).toEqual(['2026-12-17'])
  })

  it('catches up oldest first, so stopping midway leaves no gap', async () => {
    const { store } = memoryStore()
    await fill(store, 5, { now: new Date('2026-12-15T18:00:00+08:00') })
    requests = []
    failOn = '2026-12-18'
    await expect(fill(store, 5)).rejects.toMatchObject({ kind: 'http' })
    expect(dayRequests()).toEqual(['2026-12-16', '2026-12-17', '2026-12-18'])
    expect(await loaded(store, 5)).toEqual([
      '2026-12-11',
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
    ])

    failOn = null
    await fill(store, 5)
    expect((await loaded(store, 5)).at(-1)).toBe('2026-12-21')
  })

  it('starts over from the latest day when it has been away longer than the days asked for', async () => {
    const { store } = memoryStore()
    await fill(store, 2, { now: new Date('2026-12-01T18:00:00+08:00') })
    requests = []
    await fill(store, 2)
    expect(dayRequests()).toEqual(['2026-12-21', '2026-12-18'])
    expect(await loaded(store, 9)).toEqual(['2026-12-18', '2026-12-21'])
  })

  it('gets the adjustments once, then only for the dates not yet covered', async () => {
    const { store, record } = memoryStore()
    await fill(store, 2, { now: new Date('2026-12-18T18:00:00+08:00') })
    expect(eventRequests()).toHaveLength(1)
    expect(record()!.to).toBe('2026-12-18')
    const from = record()!.from

    requests = []
    await fill(store, 2)
    // The last day known is asked for again: its events may have come out later that day.
    expect(eventRequests()).toEqual(['2026-12-18..2026-12-21'])
    expect(record()).toMatchObject({ from, to: '2026-12-21' })

    requests = []
    await fill(store, 12)
    expect(eventRequests()).toHaveLength(1)
    // Ends the day before the dates known already.
    const [, to] = eventRequests()[0]!.split('..')
    expect(Date.parse(from) - Date.parse(to!)).toBe(86_400_000)
  })

  it('keeps every adjustment as the period grows either way, each once', async () => {
    dividends = [
      ['2330', '2026-12-18', '100', '90'],
      ['1101', '2026-12-21', '50', '49'],
      ['1102', '2026-11-20', '40', '39'],
    ]
    const { store } = memoryStore()
    await fill(store, 2, { now: new Date('2026-12-18T18:00:00+08:00') })
    // Out only after the day was first asked for.
    dividends.push(['2002', '2026-12-18', '30', '29'])
    await fill(store, 2)
    await fill(store, 30)
    const { adjustments } = await loadMarketDays({ venue: 'tse', count: 30, store })
    expect(adjustments.map((e) => `${e.date} ${e.code}`).toSorted()).toEqual([
      '2026-11-20 1102',
      '2026-12-18 2002',
      '2026-12-18 2330',
      '2026-12-21 1101',
    ])
    expect(adjustments).toContainEqual({
      code: '2330',
      date: '2026-12-18',
      before: 100,
      reference: 90,
    })
  })

  it('reaches the adjustments back over closures no calendar has', async () => {
    // A whole month closed, far more than the slack the first request allows for.
    for (let day = 1; day <= 30; day++) noData.add(`2026-11-${String(day).padStart(2, '0')}`)
    const { store } = memoryStore()
    await fill(store, 20)
    expect(await loaded(store, 20)).toHaveLength(20)
  })

  it('fetches a day again once its volume is final, and only once', async () => {
    const { store } = memoryStore()
    const states = async () => Object.fromEntries(await store.dates('tse'))
    await fill(store, 2, { now: new Date('2026-12-21T15:05:00+08:00') })
    expect(await states()).toEqual({ '2026-12-21': 'early', '2026-12-18': 'final' })
    expect(await loaded(store, 2)).toEqual(['2026-12-18', '2026-12-21'])

    requests = []
    await fill(store, 2, { now: new Date('2026-12-21T17:00:00+08:00') })
    expect(dayRequests()).toEqual([])
    await fill(store, 2, { now: new Date('2026-12-22T09:00:00+08:00') })
    expect(dayRequests()).toEqual(['2026-12-21'])
    expect(await states()).toEqual({ '2026-12-21': 'final', '2026-12-18': 'final' })
    await fill(store, 2, { now: new Date('2026-12-22T09:00:00+08:00') })
    expect(dayRequests()).toEqual(['2026-12-21'])
  })

  it('asks for today from 15:00, when its closes are out', async () => {
    const { store } = memoryStore()
    await fill(store, 1, { now: new Date('2026-12-21T14:59:00+08:00') })
    await fill(store, 1, { now: new Date('2026-12-21T15:00:00+08:00') })
    expect(dayRequests()).toEqual(['2026-12-18', '2026-12-21'])
  })

  it('names the oldest of several days still to come', async () => {
    const { store } = memoryStore()
    await fill(store, 3, { now: new Date('2026-12-17T18:00:00+08:00') })
    noData = new Set(['2026-12-18', '2026-12-21'])
    expect(await fill(store, 3)).toMatchObject({ awaiting: '2026-12-18' })
  })

  it('reports the days it still lacks when catching up', async () => {
    const { store } = memoryStore()
    await fill(store, 4, { now: new Date('2026-12-16T18:00:00+08:00') })
    const seen: number[] = []
    await fillMarketDays({
      venue: 'tse',
      count: 4,
      store,
      now: EVENING,
      onProgress: ({ saved }) => seen.push(saved),
    })
    expect(seen).toEqual([1, 2, 3, 4])
  })

  it('splits a long period of adjustments, which times out when asked for at once', async () => {
    const { store, record } = memoryStore()
    await store.saveAdjustments('tse', { from: '2026-12-21', to: '2026-12-21', events: [] })
    await fill(store, 600)
    const spans = eventRequests().map((span) => span.split('..'))
    expect(spans.length).toBeGreaterThan(4)
    for (const [from, to] of spans) {
      expect(Date.parse(to!) - Date.parse(from!)).toBeLessThan(180 * 86_400_000)
    }
    expect(record()!.from).toBe(spans.at(-1)![0])
  })

  it('stops asking for days when the adjustments fail, and the reverse', async () => {
    const { store, saved } = memoryStore()
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.includes('TWTAUU')) return new Response('busy', { status: 503 })
      return exchange(url)
    })
    await expect(fill(store, 60)).rejects.toMatchObject({ kind: 'http' })
    expect(saved().length).toBeLessThan(10)
    // Kept for the next call, but not used without their adjustments.
    expect(await loaded(store, 60)).toEqual([])

    const asked = requests.length
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(requests).toHaveLength(asked)
  })

  it('stops at the exchange’s first day', async () => {
    const { store } = memoryStore()
    const result = await fill(store, 5, { now: new Date('2011-01-04T18:00:00+08:00') })
    expect(dayRequests()).toEqual(['2011-01-04', '2011-01-03'])
    expect(result).toMatchObject({ saved: 2, atStart: true })
  })

  it('stops when aborted, keeping what it saved', async () => {
    const { store, saved } = memoryStore()
    const controller = new AbortController()
    const run = fillMarketDays({
      venue: 'tse',
      count: 5,
      store,
      now: EVENING,
      signal: controller.signal,
      onProgress: ({ saved: n }) => {
        if (n === 2) controller.abort()
      },
    })
    await expect(run).rejects.toMatchObject({ name: 'AbortError' })
    expect(saved()).toEqual(['2026-12-18', '2026-12-21'])
  })
})

describe('a slow exchange', () => {
  beforeEach(() => {
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
      clock = new AbortController()
      return clock.signal
    })
  })
  afterEach(() => vi.restoreAllMocks())

  it('is asked for shorter spans when a long one does not come, the latest first', async () => {
    slowBeyond = 100
    const { store, record } = memoryStore()
    await fillAdjustments('tse', { from: '2026-07-01', to: '2026-12-21' }, store)
    const spans = [...new Set(eventRequests())]
    expect(spans[0]).toBe('2026-07-01..2026-12-21')
    expect(spans[1]).toBe('2026-09-23..2026-12-21')
    expect(record()).toMatchObject({ from: '2026-07-01', to: '2026-12-21' })
  })

  it('leaves no day out between the spans, going forward either', async () => {
    const { store, record } = memoryStore()
    await store.saveAdjustments('tse', { from: '2026-01-01', to: '2026-01-31', events: [] })
    // On the first day of the second span.
    dividends = [['2330', '2026-07-30', '100', '95']]
    await fillAdjustments('tse', { from: '2026-01-01', to: '2026-12-21' }, store)
    expect(eventRequests()).toEqual(['2026-01-31..2026-07-29', '2026-07-30..2026-12-21'])
    expect(record()!.events).toHaveLength(1)
  })

  it('is given up on when even the shortest does not come', async () => {
    slowBeyond = 10
    const { store, record } = memoryStore()
    const span = { from: '2026-07-01', to: '2026-12-21' }
    await expect(fillAdjustments('tse', span, store)).rejects.toThrow('timeout')
    expect(record()).toBeNull()
  })
})

const at = (time: string) => ({ now: new Date(`2026-12-21T${time}:00+08:00`) })

describe('events that come out after the closes', () => {
  it('are asked for again until the closes are final', async () => {
    const { store } = memoryStore()
    const known = async () => (await loadMarketDays({ venue: 'tse', count: 3, store })).adjustments
    await fill(store, 3, at('15:05'))
    expect(await known()).toEqual([])

    dividends = [['2330', '2026-12-21', '100', '95']]
    await fill(store, 3, at('18:00'))
    expect(await known()).toMatchObject([{ code: '2330', date: '2026-12-21' }])

    // And no more after that.
    const asked = eventRequests().length
    await fill(store, 3, at('23:00'))
    expect(eventRequests()).toHaveLength(asked)
  })

  it('are kept when older days are asked for along with them', async () => {
    const { store, record } = memoryStore()
    await fill(store, 3, at('15:05'))
    dividends = [['2330', '2026-12-21', '100', '95']]
    await fill(store, 20, at('17:00'))
    expect(record()!.events).toMatchObject([{ code: '2330', date: '2026-12-21' }])
  })

  it('are asked for also when the day was known before its closes were', async () => {
    const { store, record } = memoryStore()
    await fillAdjustments('tse', { from: '2026-12-01', to: '2026-12-21' }, store)
    dividends = [['2330', '2026-12-21', '100', '95']]
    await fill(store, 3, at('18:00'))
    expect(record()!.events).toHaveLength(1)
  })

  it('do not fail what is all there when they are slow, nor are asked for twice at once', async () => {
    const { store } = memoryStore()
    await fill(store, 3, at('15:05'))
    const asked = eventRequests().length
    await fillMarketDays({ venue: 'tse', count: 3, store, ...at('16:00'), askAgain: false })
    expect(eventRequests()).toHaveLength(asked)
    slowBeyond = -1
    await expect(fill(store, 3, at('16:00'))).resolves.toMatchObject({ saved: 3 })
    expect(eventRequests()).toHaveLength(asked + 1)
  })
})

describe('loadMarketDays', () => {
  it('stops at a gap rather than skip over it', async () => {
    const { store } = memoryStore()
    await fill(store, 2, { now: new Date('2026-12-15T18:00:00+08:00') })
    await fill(store, 2)
    expect(await loaded(store, 10)).toEqual(['2026-12-18', '2026-12-21'])
  })

  it('leaves out days its adjustments do not reach', async () => {
    const { store } = memoryStore()
    await fill(store, 4)
    await store.saveAdjustments('tse', { from: '2026-12-17', to: '2026-12-18', events: [] })
    expect(await loaded(store, 4)).toEqual(['2026-12-17', '2026-12-18'])
  })

  it('has days whose adjustments are not known only for one who asks, and says so', async () => {
    const { store } = memoryStore()
    await fill(store, 4)
    await store.saveAdjustments('tse', { from: '2026-12-18', to: '2026-12-21', events: [] })
    const known = await loadMarketDays({ venue: 'tse', count: 4, store })
    expect(known).toMatchObject({ adjusted: true, days: [{ date: '2026-12-18' }, {}] })
    const all = await loadMarketDays({ venue: 'tse', count: 4, store, unadjusted: true })
    expect(all.adjusted).toBe(false)
    expect(all.days).toHaveLength(4)
    const some = await loadMarketDays({ venue: 'tse', count: 2, store, unadjusted: true })
    expect(some.adjusted).toBe(true)
  })

  it('has nothing before the first fill', async () => {
    expect(await loadMarketDays({ venue: 'tse', count: 5, store: memoryStore().store })).toEqual({
      days: [],
      adjustments: [],
      adjusted: true,
    })
  })
})

describe('fillAdjustments', () => {
  it('asks for what is missing only, and for the last day again when told to', async () => {
    const { store } = memoryStore()
    const span = { from: '2026-12-01', to: '2026-12-21' }
    expect(await fillAdjustments('tse', span, store)).toEqual([])
    expect(eventRequests()).toEqual(['2026-12-01..2026-12-21'])

    // The day's events came out after it was asked for.
    dividends = [['2330', '2026-12-21', '100', '95']]
    expect(await fillAdjustments('tse', span, store)).toEqual([])
    expect(eventRequests()).toHaveLength(1)
    expect(await fillAdjustments('tse', span, store, { recheck: true })).toEqual([
      { code: '2330', date: '2026-12-21', before: 100, reference: 95 },
    ])
    expect(eventRequests().slice(1)).toEqual(['2026-12-21..2026-12-21'])
  })
})
