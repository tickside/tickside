// @vitest-environment happy-dom
import { onlineManager, QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount } from '@vue/test-utils'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, ref, watch } from 'vue'

import type { Shape } from '@tickside/core/compute/patterns/search'
import { PATTERN_BY_ID } from '@tickside/core/compute/patterns/patterns'
import type { Condition } from '@tickside/core/compute/stock-features/condition'
import type * as RateLimiterModule from '@tickside/core/data/http/rate-limiter'

import type * as MarketDaysDbModule from '@/platform/market-days-db'

import type * as MarketBreadthModule from './market-breadth'
import type * as ScreenModule from './screen'

/** The network is the only fake, as in `market-breadth.test.ts`. */
vi.mock('@tickside/core/data/http/rate-limiter', async (original) => ({
  ...(await original<typeof RateLimiterModule>()),
  createRateLimiter: () => ({
    schedule: async <T>(task: () => Promise<T>, signal?: AbortSignal) => {
      signal?.throwIfAborted()
      return task()
    },
  }),
}))
vi.mock('@tickside/core/services/calendars', () => ({
  fetchTaiwanHolidays: async () => [],
  usHolidayCalendar: () => new Set<string>(),
}))

const LAST = '2026-12-21'
/** 200 weekdays up to `LAST`, oldest first. */
const DATES: string[] = []
for (let day = new Date(`${LAST}T00:00:00Z`); DATES.length < 200;) {
  if (day.getUTCDay() % 6 !== 0) DATES.unshift(day.toISOString().slice(0, 10))
  day = new Date(day.getTime() - 86_400_000)
}
/** Closes on the last days, 100 before. */
const ending = (...closes: number[]) => [
  ...Array(DATES.length - closes.length).fill(100),
  ...closes,
]

let requests: string[]
/** What TWSE is asked for, by address. */
let order: string[]
/** By code, one close for each of `DATES`; what Yahoo and the exchange both have. */
let listed: Record<string, number[]>
/** NT$ on the last day. */
let turnover: Record<string, number>
let twseDown: boolean
/** Stocks of the other exchange, with closes as in `listed`; and what of it fails. */
let otc: Record<string, number[]>
let tpexDown: 'reports' | 'lists' | 'all' | null
/** Holds back what TPEx answers. */
let tpexGate: Promise<void> | null
/** Of which TPEx's reports were asked for. */
let tpexDays: Set<string>
let yahoo: 'up' | 'down'
/** Not out yet. */
let late: string | null
/** Ex-dividends TWSE has, and what holds back its answer. */
let events: [code: string, date: string, before: number, reference: number][]
let eventsGate: Promise<void> | null
/** Holds back Yahoo's answers after the first ten. */
let gate: Promise<void> | null
/** And of its hourly bars. */
let hoursGate: Promise<void> | null
let industries: Record<string, string>
let industriesGate: Promise<void> | null
/** Codes without hourly bars on the last day. */
let quiet: string[]
/** P/E as TWSE has it, blank for a loss; and what holds back its answer. */
let ratios: Record<string, string>
/** Margin balances of TWSE's stocks up to the last day, lots, 100 before. */
let margins: Record<string, number[]>
/** Shares day-traded, on every day but the last, of which there is only the list of stocks. */
let dayTraded: Record<string, number>
let valuationGate: Promise<void> | null
let valuationDown: boolean
/** Foreign net buying by code, lots on the last days, as TWSE has it; when it is not out, or fails. */
let nets: Record<string, number[]>
let netsLate: string | null
let netsDown: boolean
/** Holds back the answer for the last day. */
let netsGate: Promise<void> | null
/** The same of the other exchange. */
let otcNets: Record<string, number[]>
/** What foreigners hold of each stock's 100 shares; and whether the last day is out. */
let held: Record<string, number>
let heldLate: boolean
/** Announced ex-dividends: code and date. */
let announced: [code: string, date: string][]

const nothing = () => Response.json({ stat: '很抱歉，沒有符合條件的資料!' })
async function answer(address: string): Promise<Response> {
  const url = new URL(address)
  if (url.hostname.includes('yahoo')) {
    const symbols = decodeURIComponent(address).match(/\d{4}\.TWO?/g) ?? []
    const hourly = address.includes('60m')
    requests.push(hourly ? 'yahoo 60m' : 'yahoo d')
    if (hourly && hoursGate) await hoursGate
    if (yahoo === 'down') return new Response('', { status: 503 })
    if (gate && requests.filter((r) => r === 'yahoo d').length > 10) await gate
    return Response.json(
      symbols.flatMap((symbol) => {
        const own = (symbol.endsWith('.TWO') ? otc : listed)[symbol.slice(0, 4)]
        if (!own) return []
        const closes = hourly
          ? own.slice(-60).map((close) => 250 - close)
          : own.filter((close) => !Number.isNaN(close))
        const dates = DATES.slice(-closes.length)
        if (hourly && quiet.includes(symbol.slice(0, 4))) {
          closes.pop()
          dates.pop()
        }
        const quote = { open: closes, high: closes, low: closes, close: closes }
        return [
          {
            symbol,
            chart: {
              timestamp: dates.map((date) => Date.parse(`${date}T09:00:00+08:00`) / 1000),
              indicators: { quote: [{ ...quote, volume: closes.map(() => 1) }] },
            },
          },
        ]
      }),
    )
  }
  if (address.includes('twse') && /TWT49U|date=/.test(address)) order.push(address)
  if (url.hostname.includes('tpex')) {
    if (tpexGate) await tpexGate
    const report = address.includes('afterTrading') || address.includes('bulletin')
    const day = url.searchParams.get('date')
    if (day && address.includes('afterTrading')) tpexDays.add(day)
    const kind = report ? 'reports' : 'lists'
    if (tpexDown === 'all' || tpexDown === kind) return new Response('', { status: 503 })
  }
  if (address.includes('t187ap03')) {
    if (!address.includes('twse')) {
      return Response.json(
        Object.keys(otc).map((code) => ({
          SecuritiesCompanyCode: code,
          DateOfListing: '20000101',
        })),
      )
    }
    return Response.json(
      Object.keys(listed).map((code) => ({ 公司代號: code, 上市日期: '20000101' })),
    )
  }
  if (address.includes('BWIBBU_ALL')) {
    requests.push('valuation')
    if (valuationGate) await valuationGate
    if (valuationDown) return new Response('', { status: 503 })
    return Response.json(
      Object.entries(ratios).map(([Code, PEratio]) => ({
        Date: '1151221',
        Code,
        Name: Code,
        PEratio,
        DividendYield: '1',
        PBratio: '1',
      })),
    )
  }
  if (address.includes('peratio_analysis')) return Response.json([])
  if (address.includes('TWT48U_ALL')) {
    return Response.json(
      announced.map(([Code, date]) => ({
        Date: `${Number(date.slice(0, 4)) - 1911}${date.slice(5, 7)}${date.slice(8)}`,
        Code,
        Name: Code,
        Exdividend: '息',
        StockDividendRatio: '',
        SubscriptionRatio: '',
        SubscriptionPricePerShare: '',
        CashDividend: '1',
      })),
    )
  }
  if (address.includes('t187ap05')) {
    if (industriesGate) await industriesGate
    if (!address.includes('twse')) return Response.json([])
    return Response.json(
      Object.entries(industries).map(([code, industry]) => ({
        資料年月: '11511',
        公司代號: code,
        公司名稱: code,
        產業別: industry,
        '營業收入-當月營收': '1',
        '營業收入-上月比較增減(%)': '1',
        '營業收入-去年同月增減(%)': '1',
      })),
    )
  }
  const compact = url.searchParams.get('date')
  if (address.includes('insti/dailyTrade')) {
    const date = compact!.replaceAll('/', '-')
    const back = DATES.length - DATES.indexOf(date)
    return Response.json({
      stat: 'ok',
      date: date.replaceAll('-', ''),
      tables: [
        {
          fields: Array.from({ length: 24 }, () => ''),
          data: Object.entries(otcNets).map(([code, own]) => {
            const net = String((own.at(-back) ?? 1) * 1000)
            const cells = Array.from({ length: 24 }, () => '0')
            for (const at of [4, 10, 23]) cells[at] = net
            return cells.with(0, code)
          }),
        },
      ],
    })
  }
  if (!address.includes('twse')) {
    return Response.json({ stat: 'ok', tables: [{ fields: [], data: [] }] })
  }
  if (compact === null) {
    if (!address.includes('TWT49U')) return nothing()
    if (eventsGate) await eventsGate
    if (events.length === 0) return nothing()
    return Response.json({
      stat: 'OK',
      fields: ['資料日期', '股票代號', '除權息前收盤價', '除權息參考價'],
      data: events.map(([code, date, before, reference]) => {
        const [year, month, day] = date.split('-')
        return [
          `${Number(year) - 1911}年${month}月${day}日`,
          code,
          String(before),
          String(reference),
        ]
      }),
    })
  }
  const date = `${compact.slice(0, 4)}-${compact.slice(4, 6)}-${compact.slice(6)}`
  if (address.includes('/fund/MI_QFIIS')) {
    requests.push(`held ${date}`)
    if (heldLate && date === LAST) return nothing()
    return Response.json({
      stat: 'OK',
      date: compact,
      fields: ['證券代號', '發行股數', '全體外資及陸資持有股數'],
      data: Object.entries(held).map(([code, own]) => [code, '100', String(own)]),
    })
  }
  if (address.includes('/MI_MARGN')) {
    requests.push(`margin ${date}`)
    const back = DATES.length - DATES.indexOf(date)
    const twice = ['今日餘額', '次一營業日限額']
    return Response.json({
      stat: 'OK',
      date: compact,
      tables: [
        { fields: ['項目'], data: [['融資']] },
        {
          fields: ['代號', ...twice, ...twice, '資券互抵', '註記'],
          data: Object.entries(margins).map(([code, own]) => {
            return [code, String(own.at(-back) ?? 100), '9999', '0', '9999', '0', ' ']
          }),
        },
      ],
    })
  }
  if (address.includes('/TWTB4U')) {
    requests.push(`day trades ${date}`)
    const names = ['證券代號', '證券名稱', '暫停現股賣出後現款買進當沖註記']
    const isOut = date !== LAST
    return Response.json({
      stat: 'OK',
      date: compact,
      tables: [
        {},
        {
          fields: isOut ? [...names, '當日沖銷交易成交股數'] : names,
          data: Object.entries(dayTraded).map(([code, shares]) =>
            isOut ? [code, code, '', String(shares)] : [code, code, ''],
          ),
        },
      ],
    })
  }
  if (address.includes('/fund/T86')) {
    requests.push(`flows ${date}`)
    if (netsDown) return new Response('', { status: 503 })
    if (netsGate && date === LAST) await netsGate
    if (date === netsLate) return nothing()
    const back = DATES.length - DATES.indexOf(date)
    return Response.json({
      stat: 'OK',
      date: compact,
      fields: [
        '證券代號',
        '外陸資買賣超股數(不含外資自營商)',
        '投信買賣超股數',
        '三大法人買賣超股數',
      ],
      data: Object.entries(nets).map(([code, own]) => {
        const net = String((own.at(-back) ?? 1) * 1000)
        return [code, net, '0', net]
      }),
    })
  }
  requests.push(`twse ${date}`)
  if (twseDown) throw new Error('offline')
  const at = DATES.indexOf(date)
  if (at < 0 || date === late) return nothing()
  const fields = ['證券代號', '成交股數', '成交金額', '開盤價', '最高價', '最低價', '收盤價']
  const data = Object.entries(listed).map(([code, closes]) => {
    const price = String(closes[at])
    return [code, '1000', String(turnover[code] ?? 1), price, price, price, price]
  })
  return Response.json({ stat: 'OK', date: compact, tables: [{ fields, data }] })
}
const lastDays = (n: number) => DATES.slice(-n).map((date) => `flows ${date}`)
const flowsAsked = () => requests.filter((one) => one.startsWith('flows')).toSorted()
/** One other page's work, put in the database behind this page's back. */
async function savedElsewhere(days: number) {
  const { marketSheetsDb } = await import('@/platform/market-sheets-db')
  const foreign = Float64Array.of(5000)
  const columns = { foreign, trust: Float64Array.of(0), total: foreign }
  for (const date of DATES.slice(-days)) {
    await marketSheetsDb.save(
      { sheet: 'institutional', venue: 'tse', date, codes: ['1101'], columns },
      Date.now(),
    )
  }
}

const asked = (what: string) => requests.filter((r) => r.startsWith(what)).length

let useScreen: typeof ScreenModule.useScreen
let useMarketBreadth: typeof MarketBreadthModule.useMarketBreadth
let marketDaysDb: typeof MarketDaysDbModule.marketDaysDb
beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.stubGlobal('IDBKeyRange', IDBKeyRange)
  vi.useFakeTimers({
    toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'],
    shouldAdvanceTime: true,
    now: new Date(`${LAST}T18:00:00+08:00`),
  })
  requests = []
  order = []
  // 1101 closes above its average on the last day, 1102 below it, 1103 far above it.
  listed = { 1101: ending(110), 1102: ending(90), 1103: ending(150) }
  turnover = { 1101: 5, 1102: 9, 1103: 7 }
  industries = { 1101: '水泥工業', 1102: '水泥工業', 1103: '食品工業' }
  twseDown = false
  otc = {}
  tpexDown = null
  tpexGate = null
  tpexDays = new Set()
  yahoo = 'up'
  late = null
  gate = null
  hoursGate = null
  events = []
  eventsGate = null
  industriesGate = null
  quiet = []
  announced = []
  nets = {}
  netsLate = null
  netsDown = false
  netsGate = null
  otcNets = {}
  held = {}
  heldLate = false
  margins = {}
  dayTraded = {}
  ratios = { 1101: '10', 1102: '12', 1103: '' }
  valuationGate = null
  valuationDown = false
  vi.stubGlobal('fetch', async (url: string) => answer(url))
  vi.resetModules()
  ;({ useScreen } = await import('./screen'))
  ;({ useMarketBreadth } = await import('./market-breadth'))
  ;({ marketDaysDb } = await import('@/platform/market-days-db'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const above: Condition = { feature: 'above-ma', slots: { days: 20 } }
const surge: Condition = { metric: 'change', op: '>', than: 0.3 }
const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } })

function open(first: Partial<ScreenModule.ScreenWish>, client = newClient()) {
  const wish = ref<ScreenModule.ScreenWish>({
    market: 'tse',
    period: 'd',
    shape: null,
    strictness: 'normal',
    conditions: [],
    industries: [],
    ...first,
  })
  let screen!: ReturnType<typeof useScreen>
  const Host = defineComponent({
    setup() {
      screen = useScreen(wish)
      return () => null
    },
  })
  const wrapper = mount(Host, { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } })
  return {
    screen,
    change: (next: Partial<ScreenModule.ScreenWish>) => (wish.value = { ...wish.value, ...next }),
    ids: () => screen.result.value.rows.map(({ id }) => id),
    done: () =>
      vi.waitFor(() => expect(screen.complete.value).toBe(true), { timeout: 10_000, interval: 20 }),
    leave: () => wrapper.unmount(),
  }
}

/** As closing the popup and opening it again: nothing is left but what is saved. */
const reopened = async () => {
  const page = open({ period: '60m' })
  await vi.waitFor(() => expect(page.screen.barsOf('tse:1101')).not.toBeNull(), { timeout: 5000 })
  return page
}
const until = (time: string) => vi.setSystemTime(new Date(`${time}:00+08:00`))

/** Fetched, and saved: that is not waited for by what is on screen. */
async function fetchedOnce() {
  const page = await reopened()
  await page.done()
  const { marketHoursDb } = await import('@/platform/market-hours-db')
  await vi.waitFor(async () => expect(await marketHoursDb.at('tse')).not.toBeNull())
  page.leave()
  requests = []
}

/** Closes that follow a pattern's drawing over the last 60 days. */
const drawn = (id: string, height = 30) => {
  const line = PATTERN_BY_ID.get(id)!.icon[0]!
  const at = (x: number) => {
    const k = Math.max(
      1,
      line.findIndex(([own]) => own >= x),
    )
    const [a, b] = [line[k - 1]!, line[k]!]
    return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])
  }
  return ending(
    ...Array.from({ length: 60 }, (_, i) => Number((100 + height * at(i / 59)).toFixed(2))),
  )
}

describe('useScreen', () => {
  it('takes the history from Yahoo at once, and only the last day from the exchange', async () => {
    const page = open({ conditions: [above] })
    await page.done()
    expect(page.screen.result.value).toMatchObject({
      date: LAST,
      total: 3,
      unknown: 0,
      alone: [2],
      without: [1],
    })
    expect(page.ids()).toEqual(['tse:1103', 'tse:1101'])
    expect(page.screen.result.value.rows[1]).toMatchObject({ close: 110, turnover: 5, match: null })
    expect(page.screen.result.value.rows[1]!.change).toBeCloseTo(0.1, 10)
    expect(new Set(requests)).toEqual(new Set(['yahoo d', `twse ${LAST}`]))
    // Another condition over the same days is worked out here, without a request.
    const before = requests.length
    page.change({ conditions: [above, surge] })
    expect(page.ids()).toEqual(['tse:1103'])
    expect(page.screen.result.value).toMatchObject({ alone: [2, 1], without: [0, 1] })
    expect(requests).toHaveLength(before)
    page.leave()
  })

  it('lists one exchange while the other gives nothing, and gets only that one afterwards', async () => {
    // Its latest report is empty even once it is back: judged by the day before.
    otc = { 5483: ending(140, 140) }
    tpexDown = 'all'
    const page = open({ market: 'all', conditions: [above] })
    await vi.waitFor(() => expect(page.screen.failed.value).toHaveLength(1), { timeout: 5000 })
    await vi.waitFor(() => expect(page.ids()).toEqual(['tse:1103', 'tse:1101']), { timeout: 5000 })
    expect(page.screen.result.value.date).toBe(LAST)
    expect(page.screen.failed.value).toMatchObject([{ venue: 'otc', none: true }])
    // Enough to count by, and nothing that Yahoo is to blame for.
    await vi.waitFor(() =>
      expect(page.screen.days.value).toBeGreaterThanOrEqual(page.screen.daysNeeded.value),
    )
    expect(page.screen.exchangeSeconds.value).toBeNull()
    const saved = await marketDaysDb.dates('tse')
    tpexDown = null
    requests = []
    page.screen.retry()
    await vi.waitFor(() => expect(page.ids()).toContain('otc:5483'), { timeout: 5000 })
    expect(asked('twse')).toBe(0)
    expect(await marketDaysDb.dates('tse')).toEqual(saved)
    page.leave()
  })

  it('goes on listing one, and saying what is missing, while the other is asked again', async () => {
    otc = { 5483: ending(140, 140) }
    tpexDown = 'all'
    const page = open({ market: 'all', conditions: [above] })
    await vi.waitFor(() => expect(page.screen.failed.value).toHaveLength(1), { timeout: 5000 })
    await vi.waitFor(() => expect(page.ids()).toHaveLength(2), { timeout: 5000 })
    await vi.waitFor(() =>
      expect(page.screen.days.value).toBeGreaterThanOrEqual(page.screen.daysNeeded.value),
    )
    const { promise, resolve } = Promise.withResolvers<void>()
    tpexGate = promise
    page.screen.retry()
    await vi.waitFor(() => expect(page.screen.failed.value[0]?.retrying).toBe(true))
    await flushPromises()
    expect(page.screen.failed.value).toMatchObject([{ venue: 'otc', none: true }])
    expect(String(page.screen.failed.value[0]!.error)).toContain('[tpex]')
    expect(page.screen.fetching.value).toBeNull()
    expect(page.screen.filling.value).toEqual([])
    expect(page.screen.days.value).toBeGreaterThanOrEqual(page.screen.daysNeeded.value)
    expect(page.ids()).toEqual(['tse:1103', 'tse:1101'])
    tpexDown = null
    resolve()
    await vi.waitFor(() => expect(page.ids()).toContain('otc:5483'), { timeout: 5000 })
    await vi.waitFor(() => expect(page.screen.failed.value).toEqual([]), { timeout: 5000 })
    page.leave()
  })

  it('does not ask an exchange day by day when only its list is missing', async () => {
    otc = { 5483: ending(140, 140) }
    tpexDown = 'lists'
    const page = open({ market: 'all' })
    await vi.waitFor(() => expect(page.screen.failed.value).toHaveLength(1), { timeout: 5000 })
    expect(String(page.screen.failed.value[0]!.error)).toContain('[tpex]')
    // For its latest day, and none of the 130 before it.
    expect(tpexDays.size).toBeLessThanOrEqual(4)
    page.leave()
  })

  it('takes the history at once also after another page had it without this exchange', async () => {
    otc = { 5483: ending(140, 140) }
    // The other page: it has the turn first, and gets TWSE's alone.
    const turn = Promise.withResolvers<void>()
    let first = true
    vi.stubGlobal('navigator', {
      onLine: true,
      locks: {
        request: async (name: string, _: unknown, task: () => Promise<unknown>) => {
          if (name === 'market-seed' && first) {
            first = false
            await turn.promise
          }
          return task()
        },
      },
    })
    const page = open({ market: 'all', conditions: [above] })
    await vi.waitFor(() => expect(first).toBe(false), { timeout: 5000 })
    const { seedMarketDays } = await import('@tickside/core/services/market-seed')
    await seedMarketDays({ store: marketDaysDb, venues: ['tse'] })
    requests = []
    turn.resolve()
    await vi.waitFor(() => expect(page.ids()).toContain('otc:5483'), { timeout: 5000 })
    expect(asked('yahoo d')).toBeGreaterThan(0)
    await page.done()
    expect(tpexDays.size).toBeLessThanOrEqual(4)
    page.leave()
  })

  it('does not offer the exchanges for what this device could not save', async () => {
    const save = vi.spyOn(marketDaysDb, 'saveDay')
    save.mockRejectedValue(new DOMException('full', 'QuotaExceededError'))
    const page = open({ conditions: [above] })
    await vi.waitFor(() => expect(page.screen.failed.value).toHaveLength(1), { timeout: 5000 })
    expect(page.screen.exchangeSeconds.value).toBeNull()
    expect(page.screen.failed.value[0]!.error).toMatchObject({ name: 'QuotaExceededError' })
    page.leave()
  })

  it('lists one exchange in hourly bars while there are none of the other', async () => {
    otc = { 5483: ending(140) }
    const page = open({ market: 'all', conditions: [] })
    await page.done()
    tpexDown = 'lists'
    page.change({ period: '60m' })
    await vi.waitFor(() => expect(page.screen.hoursAt.value).not.toBeNull(), { timeout: 5000 })
    expect(page.ids().every((id) => id.startsWith('tse:'))).toBe(true)
    expect(page.ids()).toHaveLength(3)
    expect(page.screen.result.value.unknown).toBe(0)
    expect(page.screen.failed.value).toMatchObject([{ venue: 'otc', hourly: true }])
    expect(page.screen.hoursError.value).toBeNull()
    // Alone it is an error rather than an empty list; and nothing to the other.
    page.change({ market: 'otc' })
    await vi.waitFor(() =>
      expect(page.screen.hoursError.value).toMatchObject({
        message: expect.stringContaining('[tpex]'),
      }),
    )
    page.change({ market: 'tse' })
    await vi.waitFor(() => expect(page.screen.hoursError.value).toBeNull())
    expect(page.screen.failed.value).toEqual([])
    page.leave()
  })

  it('keeps the hourly bars of an exchange that fails later, and asks again for that one alone', async () => {
    otc = { 5483: ending(140, 140) }
    vi.setSystemTime(new Date(`${LAST}T10:05:00+08:00`))
    const page = open({ market: 'all', period: '60m' })
    await vi.waitFor(() => expect(page.ids()).toContain('otc:5483'), { timeout: 5000 })
    await vi.waitFor(() => expect(page.screen.patternCounts.value).not.toBeNull())
    const had = page.ids()
    const first = page.screen.hoursAt.value!.getTime()
    tpexDown = 'lists'
    await vi.advanceTimersByTimeAsync(31 * 60_000)
    const failure = { venue: 'otc', hourly: true, none: false }
    await vi.waitFor(() => expect(page.screen.failed.value).toMatchObject([failure]))
    expect(page.ids().toSorted()).toEqual(had.toSorted())
    // The oldest there is to see.
    expect(page.screen.hoursAt.value!.getTime()).toBe(first)
    requests = []
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(asked('yahoo 60m')).toBe(0)
    tpexDown = null
    await vi.advanceTimersByTimeAsync(3 * 60_000)
    await vi.waitFor(() => expect(page.screen.failed.value).toEqual([]), { timeout: 5000 })
    expect(asked('yahoo 60m')).toBe(1)
    expect(page.screen.hoursAt.value!.getTime()).toBeGreaterThan(first)
    page.leave()
  }, 15_000)

  it('says what is missing on coming back too, while it is asked again', async () => {
    otc = { 5483: ending(140, 140) }
    tpexDown = 'all'
    const client = newClient()
    const page = open({ market: 'all', conditions: [above] }, client)
    await vi.waitFor(() => expect(page.screen.failed.value).toHaveLength(1), { timeout: 5000 })
    await vi.waitFor(() => expect(page.ids()).toHaveLength(2), { timeout: 5000 })
    page.leave()
    const { promise, resolve } = Promise.withResolvers<void>()
    tpexGate = promise
    const again = open({ market: 'all', conditions: [above] }, client)
    await vi.waitFor(() => expect(again.ids()).toHaveLength(2))
    expect(again.screen.failed.value).toMatchObject([{ venue: 'otc', none: true, retrying: true }])
    expect(again.screen.fetching.value).toBeNull()
    // Nor do the hourly bars wait for it.
    const { seedProgress } = await import('./market-seed')
    await vi.waitFor(() => expect(seedProgress.value).not.toBeNull())
    requests = []
    again.change({ period: '60m' })
    // They begin with TWSE's list, which nothing else asks for by now.
    await vi.waitFor(() => expect(asked('twse')).toBe(1))
    resolve()
    again.leave()
  })

  it('offers the exchange for the one that Yahoo has too little of, also while asked again', async () => {
    const many = Array.from({ length: 10 }, (_, i) => String(5001 + i))
    otc = Object.fromEntries(many.map((code) => [code, ending(140, 140)]))
    // Listed, and without a chart.
    for (const code of many.slice(5)) otc[code] = []
    const page = open({ market: 'all', conditions: [above] })
    await vi.waitFor(() => expect(page.screen.offered.value).toEqual(['otc']), { timeout: 5000 })
    await vi.waitFor(() => expect(page.ids()).toHaveLength(2), { timeout: 5000 })
    const seconds = page.screen.exchangeSeconds.value
    expect(seconds).toBeGreaterThan(0)
    const { promise, resolve } = Promise.withResolvers<void>()
    tpexGate = promise
    page.screen.retry()
    await vi.waitFor(() => expect(page.screen.failed.value[0]?.retrying).toBe(true))
    expect(page.screen.exchangeSeconds.value).toBe(seconds)
    expect(page.screen.fetching.value).toBeNull()
    resolve()
    await vi.waitFor(() => expect(page.screen.failed.value[0]?.retrying).toBe(false))
    // Agreed to, it is a download like any other.
    page.screen.fetchFromExchange()
    await vi.waitFor(() => expect(page.screen.exchangeSeconds.value).toBeNull())
    page.leave()
  })

  it('has an exchange up to the day before when only its latest report is missing', async () => {
    otc = { 5483: ending(140, 140) }
    tpexDown = 'reports'
    const page = open({ market: 'all', conditions: [above] })
    await vi.waitFor(() => expect(page.screen.failed.value).toHaveLength(1), { timeout: 5000 })
    await vi.waitFor(() => expect(page.ids()).toEqual(['otc:5483']), { timeout: 5000 })
    // Both are judged on the same day, the last there is of both.
    expect(page.screen.result.value).toMatchObject({ date: DATES.at(-2), total: 4 })
    expect(page.screen.failed.value).toMatchObject([{ venue: 'otc', none: false }])
    // Not for want of days: TWSE has one more than is judged.
    await vi.waitFor(() =>
      expect(page.screen.days.value).toBeGreaterThanOrEqual(page.screen.daysNeeded.value),
    )
    page.change({ market: 'tse' })
    await vi.waitFor(() => expect(page.screen.result.value.date).toBe(LAST), { timeout: 5000 })
    expect(page.screen.failed.value).toEqual([])
    page.leave()
  })

  it('does not blame Yahoo, nor offer the exchange, when it is the exchange that is down', async () => {
    twseDown = true
    tpexDown = 'all'
    listed = {}
    const down = vi.fn<(url: string) => Promise<Response>>(async (url) =>
      url.includes('yahoo') ? answer(url) : new Response('', { status: 503 }),
    )
    vi.stubGlobal('fetch', down)
    const page = open({ market: 'all' })
    await vi.waitFor(() => expect(page.screen.failed.value).toHaveLength(2), { timeout: 5000 })
    expect(page.screen.exchangeSeconds.value).toBeNull()
    expect(page.screen.failed.value.map(({ error }) => String(error))).toEqual([
      expect.stringContaining('[twse]'),
      expect.stringContaining('[tpex]'),
    ])
    page.leave()
  })

  it('puts those that meet more of the bonuses first, and leaves none out for them', async () => {
    const page = open({ conditions: [] })
    await page.done()
    const plain = page.ids()
    expect(plain).toHaveLength(3)
    page.change({ bonuses: [above, surge] })
    // 1103 meets both, 1101 one of them, and the last neither.
    expect(page.ids()).toEqual(['tse:1103', 'tse:1101', 'tse:1102'])
    expect(page.screen.result.value.rows.map(({ bonuses }) => bonuses)).toEqual([
      [true, true],
      [true, false],
      [false, false],
    ])
    expect(page.screen.result.value).toMatchObject({ alone: [], without: [], unknown: 0 })
    page.change({ bonuses: [{ not: above }] })
    const days = page.screen.daysNeeded.value
    expect(page.ids()[0]).toBe('tse:1102')
    // What cannot be told is no bonus, nor a miss, and no reason to leave one out.
    page.change({ bonuses: [{ metric: 'ma', params: { days: 5000 }, op: '>', than: 0 }] })
    // It has its days fetched as a must would.
    expect(page.screen.daysNeeded.value).toBeGreaterThan(days)
    expect(page.screen.result.value.rows.map(({ bonuses }) => bonuses)).toEqual([
      [null],
      [null],
      [null],
    ])
    page.leave()
  })

  it('asks for the day it starts from before anything that can wait', async () => {
    const page = open({ conditions: [above] })
    await page.done()
    const day = order.findIndex((address) => address.includes('MI_INDEX'))
    const adjusting = order.findIndex((address) => address.includes('TWT49U'))
    expect(day).toBeGreaterThanOrEqual(0)
    expect(adjusting).toBeGreaterThan(day)
    page.leave()
  })

  it('counts those it cannot tell of the industries asked about, and for want of a chart', async () => {
    // Listed ten days ago.
    listed[1104] = DATES.map((_, i) => (i < DATES.length - 10 ? Number.NaN : 100))
    industries[1104] = '食品工業'
    const page = open({ conditions: [above] })
    await page.done()
    await vi.waitFor(() => expect(page.screen.result.value.unknown).toBe(1))
    page.change({ industries: ['水泥工業'] })
    expect(page.screen.result.value.unknown).toBe(0)
    // Nothing but the shape is asked for, and there are too few bars to see one in.
    page.change({ industries: [], conditions: [], shape: { kind: 'pattern', id: 'v-bottom' } })
    await vi.waitFor(() => expect(page.screen.result.value.unknown).toBe(1))
    page.leave()
  })

  it('lists every stock that traded when nothing is asked of them', async () => {
    const page = open({})
    await page.done()
    expect(page.ids()).toEqual(['tse:1102', 'tse:1103', 'tse:1101'])
    page.leave()
  })

  it('asks before going to the exchange day by day when Yahoo cannot be reached', async () => {
    yahoo = 'down'
    const page = open({ conditions: [above] })
    await vi.waitFor(() => expect(page.screen.exchangeSeconds.value).toBe(130 * 2.5), {
      timeout: 15_000,
    })
    expect(page.screen.failed.value[0]).toMatchObject({ venue: 'tse', error: { source: 'yahoo' } })
    // Not known, as against none.
    expect(page.screen.countOf(above)).toBeUndefined()
    expect(asked('twse')).toBeLessThan(5)
    page.leave()
  }, 20_000)

  it('goes to the exchange at once when told to, and on with it after leaving', async () => {
    yahoo = 'down'
    // Nor is there any waiting for the ex-dividends.
    let release!: () => void
    eventsGate = new Promise((resolve) => (release = resolve))
    const client = newClient()
    const first = open({ conditions: [above] }, client)
    await vi.waitFor(() => expect(first.screen.exchangeSeconds.value).not.toBeNull(), {
      timeout: 15_000,
    })
    const before = asked('yahoo')
    first.screen.fetchFromExchange()
    await vi.waitFor(() => expect(asked('twse')).toBeGreaterThan(10), { timeout: 5000 })
    first.leave()
    const page = open({ conditions: [above] }, client)
    expect(page.screen.exchangeSeconds.value).toBeNull()
    release()
    await page.done()
    expect(page.screen.exchangeSeconds.value).toBeNull()
    expect(page.ids()).toEqual(['tse:1103', 'tse:1101'])
    expect(asked('twse')).toBeGreaterThanOrEqual(130)
    expect(asked('yahoo')).toBe(before)
    page.leave()
  }, 20_000)

  it('does not download again what another window has while this one waited for it', async () => {
    vi.stubGlobal('navigator', {
      locks: {
        request: async (name: string, _: unknown, task: () => Promise<unknown>) => {
          if (name === 'market-seed') {
            for (const [at, date] of DATES.entries()) {
              const column = Float64Array.from(Object.values(listed), (closes) => closes[at]!)
              const prices = { open: column, high: column, low: column, close: column }
              const day = { venue: 'tse' as const, date, codes: Object.keys(listed), ...prices }
              await marketDaysDb.saveDay({ ...day, volume: column, turnover: column }, 'final')
            }
          }
          return task()
        },
      },
    })
    const page = open({ conditions: [above] })
    await page.done()
    expect(page.ids()).toEqual(['tse:1103', 'tse:1101'])
    expect(asked('yahoo')).toBe(0)
    page.leave()
  })

  it('shows what it can before the ex-dividends are in, says so, and corrects it', async () => {
    let release!: () => void
    eventsGate = new Promise((resolve) => (release = resolve))
    // 60 after a reference price of 50 is a rise, not a fall from 100.
    events = [['1102', LAST, 100, 50]]
    listed[1102] = ending(60)
    const page = open({ conditions: [above] })
    await vi.waitFor(() => expect(page.ids()).toEqual(['tse:1103', 'tse:1101']), { timeout: 5000 })
    expect(page.screen.unadjusted.value).toBe(true)
    expect(page.screen.complete.value).toBe(false)
    release()
    await page.done()
    expect(page.screen.unadjusted.value).toBe(false)
    expect(page.ids()).toEqual(['tse:1102', 'tse:1103', 'tse:1101'])
    page.leave()
  })

  it('adjusts hourly bars by what is known, whenever that comes', async () => {
    let release!: () => void
    eventsGate = new Promise((resolve) => (release = resolve))
    events = [['1101', LAST, 100, 50]]
    const page = open({ period: '60m' })
    const first = () => page.screen.barsOf('tse:1101')?.close[0]
    await vi.waitFor(() => expect(first()).toBe(150), { timeout: 5000 })
    release()
    await vi.waitFor(() => expect(first()).toBe(75), { timeout: 5000 })
    expect(asked('yahoo 60m')).toBe(1)
    page.leave()
  })

  it('finds the shape asked for, the most alike first, among those that meet the rest', async () => {
    const [w, vee] = [drawn('double-bottom'), drawn('v-bottom')]
    const rough = w.map((close, i) => close + (i % 2) * 5)
    listed = { 1101: rough, 1102: w, 1103: vee, 1104: ending(100) }
    const page = open({ shape: { kind: 'pattern', id: 'double-bottom' } })
    await page.done()
    expect(page.ids()).toEqual(['tse:1102', 'tse:1101'])
    const [first] = page.screen.result.value.rows
    expect(first!.match!.lines[0]).toHaveLength(5)
    expect(first!.bars!.close.at(-1)).toBe(w.at(-1))
    const countOf = (id: string) => page.screen.patternCounts.value?.get(id)
    await vi.waitFor(() => expect(countOf('double-bottom')).toBe(2))
    // The second half of a W is a V as well; a flat line is nothing at all.
    expect(countOf('v-bottom')).toBe(3)
    expect(countOf('double-top')).toBe(0)
    // Its last day falls: only the rough one ends on a rise.
    page.change({ conditions: [{ metric: 'close', op: '>', than: w.at(-1)! }] })
    expect(page.ids()).toEqual(['tse:1101'])
    expect(countOf('double-bottom')).toBe(1)
    page.leave()
  })

  it('tells how far along each is, and lists only those asked for', async () => {
    const done = drawn('double-bottom')
    // Turns between the two bottoms at 116.4, and stays well under it.
    const early = done.map((close, i) => (i > done.length - 15 ? Math.min(close, 111) : close))
    listed = { 1101: done, 1102: early }
    const shape: Shape = { kind: 'pattern', id: 'double-bottom' }
    const page = open({ shape })
    await page.done()
    const { stages, rows } = page.screen.result.value
    expect(stages).toEqual({
      forming: 1,
      'near-up': 0,
      'near-down': 0,
      'past-up': 1,
      'past-down': 0,
    })
    const own = Object.fromEntries(rows.map(({ id, match }) => [id, match!.stage!]))
    // The highest close there: the days do not fall on the turn itself.
    expect(own['tse:1101']!.price).toBe(Math.max(...done.slice(-40, -20)))
    expect(own['tse:1101']!.past).toBeGreaterThan(0)
    page.change({ stage: 'forming' })
    expect(page.ids()).toEqual(['tse:1102'])
    // How many there are of the others is still to be seen.
    expect(page.screen.result.value.stages).toEqual(stages)
    page.change({ stage: 'near-up' })
    expect(page.ids()).toEqual([])
    page.leave()
  })

  const cheap: Condition = { feature: 'pe-between', slots: { from: 0, to: 11 } }
  it('asks what companies are worth only once a condition takes it, and finds by it', async () => {
    const page = open({ conditions: [above] })
    await page.done()
    expect(asked('valuation')).toBe(0)
    let release!: () => void
    valuationGate = new Promise((resolve) => (release = resolve))
    page.change({ conditions: [above, cheap] })
    await vi.waitFor(() => expect(asked('valuation')).toBe(1))
    // Until it is in, none is not an answer.
    expect(page.screen.awaitingData.value).toBe(true)
    expect(page.screen.complete.value).toBe(false)
    expect(page.screen.countOf(cheap)).toBeUndefined()
    release()
    await page.done()
    expect(page.screen.awaitingData.value).toBe(false)
    // 1102 is cheaper than some but below its average; 1103 makes a loss, which is no bargain.
    expect(page.ids()).toEqual(['tse:1101'])
    expect(page.screen.result.value).toMatchObject({ alone: [2, 1], without: [0, 1], unknown: 0 })
    page.leave()
  })

  it('counts one that is only looked at, without judging the list by it', async () => {
    const page = open({ conditions: [above] })
    await page.done()
    page.change({ looking: [cheap] })
    await vi.waitFor(() => expect(page.screen.countOf(cheap)).toBe(1))
    expect(asked('valuation')).toBe(1)
    expect(page.ids()).toEqual(['tse:1103', 'tse:1101'])
    page.leave()
  })

  it('does not count none where nothing could be told', async () => {
    ratios = {}
    const page = open({ conditions: [above], looking: [cheap] })
    await page.done()
    await vi.waitFor(() => expect(asked('valuation')).toBe(1))
    await flushPromises()
    expect(page.screen.companiesFailed.value.size).toBe(0)
    expect(page.screen.countOf(cheap)).toBeUndefined()
    expect(page.screen.countOf(above)).toBe(2)
    page.leave()
  })

  it('says what of the companies did not come, and gets it when asked again', async () => {
    valuationDown = true
    const page = open({ conditions: [cheap] })
    await vi.waitFor(() => expect([...page.screen.companiesFailed.value]).toEqual(['valuation']), {
      timeout: 10_000,
    })
    expect(page.screen.awaitingData.value).toBe(false)
    // Not known of any, rather than none of them.
    expect(page.screen.countOf(cheap)).toBeUndefined()
    await vi.waitFor(() => expect(page.screen.result.value.unknown).toBe(3))
    valuationDown = false
    page.screen.retry()
    await vi.waitFor(() => expect(page.ids()).toEqual(['tse:1101']), { timeout: 10_000 })
    page.leave()
  }, 25_000)

  const run: Condition = { feature: 'foreign-buy-run', slots: { days: 3, times: 0 } }
  const record: Condition = { feature: 'foreign-buy-record', slots: { days: 60 } }

  it('downloads only the days of trading a condition reads, once it is picked', async () => {
    nets = { 1101: [5, 5, 5], 1102: [5, -5, 5], 1103: [-5, 5, 5] }
    const page = open({ conditions: [above], looking: [run] })
    await page.done()
    // Looked at: there is no telling yet, and nobody is asked.
    expect(page.screen.countOf(run)).toBeNull()
    expect(flowsAsked()).toEqual([])
    page.change({ conditions: [above, run] })
    expect(page.screen.awaitingData.value).toBe(true)
    await page.done()
    expect(page.ids()).toEqual(['tse:1101'])
    expect(page.screen.result.value).toMatchObject({ date: LAST, alone: [2, 1], unknown: 0 })
    expect(flowsAsked()).toEqual(lastDays(3))
    // Let go of again, it still counts by what is there.
    page.change({ conditions: [above] })
    await vi.waitFor(() => expect(page.screen.countOf(run)).toBe(1))
    expect(flowsAsked()).toHaveLength(3)
    page.leave()
  })

  it('goes by the day before, closes and all, until the day’s trading is told', async () => {
    // By the closes of the last day 1103 alone would be above.
    listed = { 1101: ending(120, 120, 90), 1102: ending(90), 1103: ending(80, 80, 150) }
    nets = { 1101: [5, 5, 5, -5], 1103: [5, 5, 5, 5] }
    netsLate = LAST
    const page = open({ conditions: [above, run] })
    await page.done()
    expect(page.screen.result.value.date).toBe(DATES.at(-2))
    expect(page.screen.awaitingSheets.value).toBe(LAST)
    expect(page.ids()).toEqual(['tse:1101'])
    expect(page.screen.result.value.rows[0]).toMatchObject({ close: 120 })
    // One more than usual, in place of the one that is not out.
    expect(new Set(flowsAsked())).toEqual(new Set(lastDays(4)))
    // What takes no trading goes on by the last day.
    page.change({ conditions: [above] })
    expect(page.screen.result.value.date).toBe(LAST)
    expect(page.ids()).toEqual(['tse:1103'])
    page.leave()
  })

  it('judges margin and day trades on the last day both are told of', async () => {
    margins = { 1101: [100, 100, 100, 100, 100, 200, 100], 1102: [100], 1103: [100, 300] }
    const grown: Condition = { feature: 'margin-up', slots: { days: 5, ratio: 0.5, lots: 100 } }
    const page = open({ conditions: [grown] })
    await page.done()
    // One day is enough for neither, and a stock is told apart from the day it is asked of.
    expect(page.screen.result.value.date).toBe(LAST)
    expect(page.ids()).toEqual(['tse:1103'])
    expect(requests.filter((one) => one.startsWith('margin'))).toHaveLength(6)
    dayTraded = { 1101: 500, 1103: 100 }
    page.change({ conditions: [grown, { feature: 'day-trade-allowed' }] })
    await vi.waitFor(() => expect(page.screen.result.value.date).toBe(DATES.at(-2)), {
      timeout: 10_000,
    })
    await vi.waitFor(() => expect(page.ids()).toEqual(['tse:1101']), { timeout: 10_000 })
    expect(page.screen.awaitingSheets.value).toBe(LAST)
    page.leave()
  })

  it('asks before it downloads for minutes, and goes on once agreed to', async () => {
    nets = { 1101: [90], 1102: [1, 90, 5] }
    const page = open({ conditions: [record] })
    await page.done()
    expect([...page.screen.sheets.offered.value]).toEqual(['institutional'])
    expect(page.screen.sheets.seconds.value).toBe(150)
    expect(flowsAsked()).toEqual([])
    // Not known of any, rather than none of them.
    expect(page.screen.result.value).toMatchObject({ rows: [], unknown: 3 })
    page.screen.sheets.agree()
    await vi.waitFor(() => expect(page.ids()).toEqual(['tse:1101']), { timeout: 10_000 })
    expect(page.screen.sheets.offered.value.size).toBe(0)
    expect(flowsAsked()).toEqual(lastDays(60))
    page.leave()
  })

  const heavily: Condition = { feature: 'foreign-holding-high', slots: { ratio: 0.3 } }
  const all5 = { 1101: [5, 5, 5, 5, 5], 1102: [5, 5, 5, 5, 5], 1103: [5, 5, 5, 5, 5] }
  const three = ['tse:1101', 'tse:1102', 'tse:1103']

  it('has as many days back from the day judged, where another report is a day behind', async () => {
    nets = all5
    held = { 1101: 50, 1102: 50, 1103: 50 }
    heldLate = true
    const page = open({ conditions: [run] })
    await page.done()
    expect(page.ids().toSorted()).toEqual(three)
    page.change({ conditions: [run, heavily] })
    await vi.waitFor(() => expect(page.ids().toSorted()).toEqual(three), { timeout: 5000 })
    expect(page.screen.result.value).toMatchObject({ date: DATES.at(-2), alone: [3, 3] })
    page.leave()
  })

  it('has as many days back from the day judged, where the other exchange is behind', async () => {
    // Its latest report is empty: both are judged by the day before.
    otc = { 5483: ending(140, 140) }
    nets = all5
    otcNets = { 5483: [5, 5, 5, 5, 5] }
    const page = open({ market: 'all', conditions: [run] })
    await page.done()
    expect(page.screen.result.value.date).toBe(DATES.at(-2))
    expect(page.ids().toSorted()).toEqual(['otc:5483', ...three])
    page.leave()
  })

  it('finds what another page has saved while this one waited for its turn', async () => {
    let turn!: () => void
    const waited = new Promise<void>((resolve) => (turn = resolve))
    vi.stubGlobal('navigator', {
      onLine: true,
      locks: {
        request: async (name: string, _: unknown, task: () => Promise<unknown>) => {
          if (name.startsWith('market-sheets')) await waited
          return task()
        },
      },
    })
    const page = open({ conditions: [run] })
    await vi.waitFor(() => expect(page.screen.result.value.total).toBe(3), { timeout: 5000 })
    await savedElsewhere(3)
    turn()
    await page.done()
    expect(page.ids()).toEqual(['tse:1101'])
    expect(flowsAsked()).toEqual([])
    page.leave()
  })

  it('has the closes that the days of a report are told by, whatever the period', async () => {
    const page = open({ period: '60m', conditions: [record] })
    await vi.waitFor(
      () => expect([...page.screen.sheets.offered.value]).toEqual(['institutional']),
      { timeout: 10_000 },
    )
    expect(page.screen.awaitingData.value).toBe(false)
    page.leave()
  }, 15_000)

  it('does not take too few days for a short run', async () => {
    nets = all5
    const long: Condition = { feature: 'foreign-buy-run', slots: { days: 10, times: 0 } }
    const page = open({ conditions: [run], bonuses: [long] })
    // What the short one takes comes though the long one waits for a yes.
    await vi.waitFor(() => expect(page.ids().toSorted()).toEqual(three), { timeout: 5000 })
    expect(flowsAsked()).toEqual(lastDays(3))
    expect([...page.screen.sheets.offered.value]).toEqual(['institutional'])
    expect(page.screen.result.value.rows.map(({ bonuses }) => bonuses)).toEqual([
      [null],
      [null],
      [null],
    ])
    page.change({ conditions: [run, long], bonuses: [] })
    expect(page.screen.result.value).toMatchObject({ rows: [], unknown: 3 })
    page.leave()
  })

  describe('with all but the last day there', () => {
    beforeEach(async () => {
      nets = all5
      await savedElsewhere(4)
      const page = indexedDB.open('tickside-market-sheets')
      const db = await new Promise<IDBDatabase>((resolve) => {
        page.addEventListener('success', () => resolve(page.result))
      })
      const gone = db.transaction('sheets', 'readwrite')
      gone.objectStore('sheets').delete(['institutional', 'tse', LAST])
      await new Promise((resolve) => gone.addEventListener('complete', resolve))
      db.close()
    })

    it('is still looking, not told that it is not out, while the last is on its way', async () => {
      let release!: () => void
      netsGate = new Promise((resolve) => (release = resolve))
      const page = open({ conditions: [run] })
      await vi.waitFor(() => expect(flowsAsked()).toEqual(lastDays(1)), { timeout: 5000 })
      await vi.waitFor(() => expect(page.ids()).toEqual(['tse:1101']))
      expect(page.screen.result.value.date).toBe(DATES.at(-2))
      expect(page.screen.awaitingSheets.value).toBeNull()
      expect(page.screen.complete.value).toBe(false)
      expect(page.screen.sheets.progress.value).toEqual([
        { sheet: 'institutional', saved: 2, need: 3 },
      ])
      release()
      await page.done()
      expect(page.screen.result.value.date).toBe(LAST)
      page.leave()
    })

    it('says that the last did not come, rather than that it is not out', async () => {
      netsDown = true
      const page = open({ conditions: [run] })
      await vi.waitFor(
        () => expect([...page.screen.sheets.stale.value]).toEqual(['institutional']),
        { timeout: 10_000 },
      )
      expect(page.ids()).toEqual(['tse:1101'])
      expect(page.screen.sheets.failed.value.size).toBe(0)
      expect(page.screen.awaitingSheets.value).toBeNull()
      page.leave()
    }, 15_000)

    it('has news for the counts once what is saved is read, with none of it picked', async () => {
      const page = open({ conditions: [above], looking: [run] })
      await page.done()
      const seen: unknown[] = []
      const stop = watch(page.screen.awaited, () => seen.push(page.screen.countOf(run)), {
        immediate: true,
      })
      await vi.waitFor(() => expect(seen.at(-1)).toBe(1))
      expect(flowsAsked()).toEqual([])
      stop()
      page.leave()
    })
  })

  it('says that trading did not come, and gets it when asked again', async () => {
    nets = { 1101: [5, 5, 5] }
    netsDown = true
    const page = open({ conditions: [run] })
    await vi.waitFor(
      () => expect([...page.screen.sheets.failed.value]).toEqual(['institutional']),
      { timeout: 10_000 },
    )
    expect(page.screen.awaitingData.value).toBe(false)
    expect(page.screen.countOf(run)).toBeUndefined()
    netsDown = false
    page.screen.retry()
    await vi.waitFor(() => expect(page.ids()).toContain('tse:1101'), { timeout: 10_000 })
    expect(page.screen.sheets.failed.value.size).toBe(0)
    page.leave()
  }, 25_000)

  it('puts a bonus before a better likeness', async () => {
    const w = drawn('double-bottom')
    const rough = w.map((close, i) => close + (i % 2) * 5)
    listed = { 1101: rough, 1102: w }
    const page = open({ shape: { kind: 'pattern', id: 'double-bottom' } })
    await page.done()
    expect(page.ids()).toEqual(['tse:1102', 'tse:1101'])
    // Only the rough one ends above.
    page.change({ bonuses: [{ metric: 'close', op: '>', than: w.at(-1)! }] })
    expect(page.ids()).toEqual(['tse:1101', 'tse:1102'])
    page.leave()
  })

  it('looks for a line of one’s own, but not for the stock it was taken from', async () => {
    listed = { 1101: drawn('double-bottom'), 1102: drawn('double-bottom', 40), 1103: ending(100) }
    const points = PATTERN_BY_ID.get('double-bottom')!.icon[0]!
    const page = open({ shape: { kind: 'drawing', points }, except: 'tse:1101' })
    await page.done()
    expect(page.ids()).toEqual(['tse:1102'])
    expect(page.screen.result.value.closest).toBe(false)
    // One nobody looks like: those that come nearest, still without the stock it was taken from.
    const upsideDown = points.map(([x, y]) => [x, 0.6 * y + 0.4 * x] as const)
    page.change({ shape: { kind: 'drawing', points: upsideDown }, strictness: 'strict' })
    expect(page.screen.result.value.closest).toBe(true)
    expect(page.ids()).toEqual(['tse:1102'])
    // A line that is none yet finds nothing, rather than everything.
    page.change({ shape: { kind: 'drawing', points: [[0.5, 0.5]] } })
    expect(page.ids()).toEqual([])
    page.leave()
  })

  it('looks at hourly bars when asked to, and fetches those only then', async () => {
    listed = { 1101: drawn('v-bottom'), 1102: drawn('double-bottom'), 1103: ending(100) }
    const page = open({ shape: { kind: 'pattern', id: 'double-bottom' } })
    await page.done()
    expect(asked('yahoo 60m')).toBe(0)
    // The fake's hours are its days upside down.
    page.change({ shape: { kind: 'pattern', id: 'double-top' } })
    expect(page.ids()).toEqual([])
    page.change({ period: '60m' })
    expect(page.screen.complete.value).toBe(false)
    await page.done()
    expect(asked('yahoo 60m')).toBe(1)
    expect(page.ids()).toEqual(['tse:1102'])
    expect(page.screen.result.value.rows[0]!.bars!.date.at(-1)).toBe(`${LAST} 09:00`)
    page.leave()
  })

  it('leaves out of the hourly ones who has not traded today, or goes ex today', async () => {
    const shape = drawn('v-bottom')
    listed = { 1101: shape, 1102: shape, 1103: shape }
    // Before the day's closes are out: yesterday's are the last known.
    late = LAST
    quiet = ['1102']
    announced = [
      ['1103', LAST],
      ['1101', '2026-12-18'],
    ]
    const page = open({ period: '60m' })
    await page.done()
    await vi.waitFor(() => expect(page.screen.barsOf('tse:1103')).toBeNull())
    expect(page.screen.barsOf('tse:1102')).toBeNull()
    expect(page.screen.barsOf('tse:1101')).not.toBeNull()
    page.leave()
  })

  it('fetches the hourly ones again while the market is open, and once after it', async () => {
    vi.setSystemTime(new Date(`${LAST}T12:50:00+08:00`))
    const page = open({ period: '60m' })
    await page.done()
    const first = asked('yahoo 60m')
    expect(first).toBeGreaterThan(0)
    await vi.advanceTimersByTimeAsync(31 * 60_000)
    await vi.waitFor(() => expect(asked('yahoo 60m')).toBeGreaterThan(first))
    await page.done()
    // Those there are stay on screen meanwhile.
    expect(page.screen.fetching.value).toBeNull()
    const second = asked('yahoo 60m')
    await vi.advanceTimersByTimeAsync(60 * 60_000)
    await vi.waitFor(() => expect(asked('yahoo 60m')).toBeGreaterThan(second))
    const last = asked('yahoo 60m')
    await vi.advanceTimersByTimeAsync(3 * 60 * 60_000)
    expect(asked('yahoo 60m')).toBe(last)
    page.leave()
  }, 20_000)

  it('fetches the last hourly bars also when it was elsewhere at the close, until they come', async () => {
    vi.setSystemTime(new Date(`${LAST}T13:25:00+08:00`))
    const page = open({ period: '60m' })
    await page.done()
    const before = asked('yahoo 60m')
    page.change({ period: 'd' })
    vi.setSystemTime(new Date(`${LAST}T13:52:00+08:00`))
    await vi.advanceTimersByTimeAsync(61_000)
    expect(asked('yahoo 60m')).toBe(before)
    yahoo = 'down'
    page.change({ period: '60m' })
    await vi.waitFor(() => expect(asked('yahoo 60m')).toBeGreaterThan(before))
    // Those there are stay on screen.
    expect(page.screen.hoursError.value).toBeNull()
    await vi.advanceTimersByTimeAsync(30_000)
    yahoo = 'up'
    const failed = page.screen.hoursAt.value!.getTime()
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    await vi.waitFor(() => expect(page.screen.hoursAt.value!.getTime()).toBeGreaterThan(failed))
    page.leave()
  }, 20_000)

  it('opens again without fetching a bar until the market has traded since', async () => {
    await fetchedOnce()
    // LAST is a Monday: later that evening, and before the next open.
    for (const time of [`${LAST}T23:00`, '2026-12-22T08:50']) {
      until(time)
      const page = await reopened()
      await page.done()
      expect(page.screen.hoursAt.value!.toISOString()).toMatch(`${LAST}T10:00`)
      page.leave()
    }
    expect(asked('yahoo 60m')).toBe(0)
  })

  it('shows the bars of the day before while those of today come', async () => {
    await fetchedOnce()
    until('2026-12-22T10:05')
    let release!: () => void
    hoursGate = new Promise((resolve) => (release = resolve))
    const page = await reopened()
    await vi.waitFor(() => expect(asked('yahoo 60m')).toBe(1))
    expect(page.screen.hoursAt.value!.toISOString()).toMatch(`${LAST}T10:00`)
    // Nothing is said to be downloading: there is something to look at.
    expect(page.screen.fetching.value).toBeNull()
    release()
    await vi.waitFor(() =>
      expect(page.screen.hoursAt.value!.getTime()).toBeGreaterThan(
        new Date('2026-12-22T10:00:00+08:00').getTime(),
      ),
    )
    page.leave()
  })

  it('does not go by bars that lack more than the day under way', async () => {
    await fetchedOnce()
    until('2026-12-23T10:05')
    yahoo = 'down'
    const page = open({ period: '60m' })
    await vi.waitFor(() => expect(page.screen.hoursError.value).not.toBeNull(), { timeout: 5000 })
    expect(page.screen.barsOf('tse:1101')).toBeNull()
    page.leave()
  })

  it('says so when newer bars do not come, and asks again until they do, also after the close', async () => {
    await fetchedOnce()
    until('2026-12-22T14:30')
    yahoo = 'down'
    const page = await reopened()
    // The request is tried again a few times first.
    await vi.advanceTimersByTimeAsync(60_000)
    const failure = { venue: 'tse', hourly: true, none: false }
    await vi.waitFor(() => expect(page.screen.failed.value).toMatchObject([failure]))
    expect(page.screen.hoursAt.value!.toISOString()).toMatch(`${LAST}T10:00`)
    yahoo = 'up'
    await vi.advanceTimersByTimeAsync(3 * 60_000)
    await vi.waitFor(() => expect(page.screen.failed.value).toEqual([]))
    expect(page.screen.hoursAt.value!.toISOString()).toMatch('2026-12-22')
    page.leave()
  }, 15_000)

  it('is not done with one exchange saved while the other is on its way, or fails', async () => {
    otc = { 5483: ending(140, 140) }
    const both = open({ market: 'all' })
    await both.done()
    both.leave()
    tpexDown = 'lists'
    await fetchedOnce()
    tpexDown = null
    let release!: () => void
    hoursGate = new Promise((resolve) => (release = resolve))
    const shape = { kind: 'pattern', id: 'double-top' } as const
    const page = open({ market: 'all', period: '60m', shape })
    await vi.waitFor(() => expect(asked('yahoo 60m')).toBe(1), { timeout: 5000 })
    expect(page.screen.hoursAt.value).not.toBeNull()
    expect(page.screen.complete.value).toBe(false)
    expect(page.screen.fetching.value).not.toBeNull()
    // Not for having traded too little.
    expect(page.screen.result.value.unknown).toBe(0)
    yahoo = 'down'
    release()
    await vi.advanceTimersByTimeAsync(60_000)
    const failure = { venue: 'otc', hourly: true, none: true }
    await vi.waitFor(() => expect(page.screen.failed.value).toMatchObject([failure]))
    yahoo = 'up'
    await vi.advanceTimersByTimeAsync(3 * 60_000)
    await vi.waitFor(() => expect(page.screen.failed.value).toEqual([]), { timeout: 5000 })
    await page.done()
    page.leave()
  }, 30_000)

  it('has the saved bars without a connection too', async () => {
    await fetchedOnce()
    onlineManager.setOnline(false)
    try {
      const page = await reopened()
      expect(page.screen.hoursError.value).toBeNull()
      page.leave()
    } finally {
      onlineManager.setOnline(true)
    }
  })

  it('does nothing for them before the open, though quotes move by then', async () => {
    await fetchedOnce()
    until('2026-12-22T08:35')
    const page = await reopened()
    await page.done()
    const { marketHoursDb } = await import('@/platform/market-hours-db')
    const read = vi.spyOn(marketHoursDb, 'at')
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(read).not.toHaveBeenCalled()
    // And they go on with the open.
    await vi.advanceTimersByTimeAsync(20 * 60_000)
    await vi.waitFor(() => expect(asked('yahoo 60m')).toBeGreaterThan(0))
    read.mockRestore()
    page.leave()
  }, 15_000)

  it.each(['10:05', '14:30'])('asks again when there were none at all, at %s', async (time) => {
    await fetchedOnce()
    until(`2026-12-23T${time}`)
    yahoo = 'down'
    const page = open({ period: '60m' })
    await vi.waitFor(() => expect(asked('yahoo 60m')).toBeGreaterThan(0), { timeout: 5000 })
    await vi.advanceTimersByTimeAsync(60_000)
    await vi.waitFor(() => expect(page.screen.hoursError.value).not.toBeNull())
    yahoo = 'up'
    await vi.advanceTimersByTimeAsync(3 * 60_000)
    await vi.waitFor(() => expect(page.screen.barsOf('tse:1101')).not.toBeNull())
    expect(page.screen.hoursError.value).toBeNull()
    page.leave()
  })

  it('renews them half an hour after they were asked for, not after the page was opened', async () => {
    until(`${LAST}T10:00`)
    await fetchedOnce()
    until(`${LAST}T10:28`)
    const page = await reopened()
    expect(asked('yahoo 60m')).toBe(0)
    await vi.advanceTimersByTimeAsync(3 * 60_000)
    await vi.waitFor(() => expect(asked('yahoo 60m')).toBe(1))
    page.leave()
  })

  it('goes by the hours that were over when they were fetched', async () => {
    // The last bar is labelled nine o'clock.
    vi.setSystemTime(new Date(`${LAST}T08:58:00+08:00`))
    const page = open({ period: '60m' })
    await page.done()
    const bars = () => page.screen.barsOf('tse:1101')!
    expect(bars().date.at(-1)).toBe('2026-12-18 09:00')
    // Not by now being later.
    vi.setSystemTime(new Date(`${LAST}T09:03:00+08:00`))
    page.change({ period: 'd' })
    await vi.waitFor(() => expect(bars().date.at(-1)).toBe('2026-12-18'))
    page.change({ period: '60m' })
    await vi.waitFor(() => expect(bars().date.at(-1)).toBe('2026-12-18 09:00'))
    page.leave()
  })

  it('keeps yesterday’s hourly charts while few have traded today', async () => {
    quiet = ['1102', '1103']
    const page = open({ period: '60m' })
    await page.done()
    const charted = ['tse:1101', 'tse:1102', 'tse:1103'] as const
    expect(charted.filter((id) => page.screen.barsOf(id) !== null)).toEqual(charted)
    page.leave()
  })

  it('is not done while the industry picked is not known', async () => {
    let release!: () => void
    industriesGate = new Promise((resolve) => (release = resolve))
    const page = open({ industries: ['食品工業'] })
    await vi.waitFor(() => expect(page.ids()).toHaveLength(3), { timeout: 5000 })
    await vi.waitFor(() => expect(page.screen.filling.value).toEqual([]), { timeout: 5000 })
    expect(page.screen.awaitingIndustries.value).toBe(true)
    expect(page.screen.complete.value).toBe(false)
    release()
    await page.done()
    expect(page.ids()).toEqual(['tse:1103'])
    page.leave()
  })

  it('says which industries are found, and keeps to those picked', async () => {
    const page = open({ conditions: [] })
    await page.done()
    await vi.waitFor(() =>
      expect(page.screen.result.value.industries).toEqual([
        { name: '水泥工業', count: 2 },
        { name: '食品工業', count: 1 },
      ]),
    )
    page.change({ industries: ['食品工業'] })
    expect(page.ids()).toEqual(['tse:1103'])
    expect(page.screen.result.value.industries).toHaveLength(2)
    // In any of them, not in all.
    page.change({ industries: ['食品工業', '水泥工業'] })
    expect(page.ids().toSorted()).toEqual(['tse:1101', 'tse:1102', 'tse:1103'])
    page.leave()
  })

  it('shows the most traded while the rest comes in', async () => {
    const codes = Array.from({ length: 560 }, (_, i) => String(2000 + i))
    listed = Object.fromEntries(codes.map((code) => [code, ending(110)]))
    turnover = Object.fromEntries(codes.map((code, i) => [code, 1 + i]))
    let release!: () => void
    gate = new Promise((resolve) => (release = resolve))
    const page = open({ conditions: [above] })
    await vi.waitFor(() => expect(page.ids()).toHaveLength(500), { timeout: 10_000 })
    expect(page.screen.fetching.value).toEqual({ stocks: 500, total: 560 })
    expect(page.screen.complete.value).toBe(false)
    expect((await marketDaysDb.dates('tse')).size).toBe(0)
    release()
    await page.done()
    expect(page.ids()).toHaveLength(560)
    expect(page.screen.fetching.value).toBeNull()
    page.leave()
  }, 20_000)

  it('is fetched once for every screen, though the first is left', async () => {
    const client = newClient()
    const page = open({ conditions: [above] }, client)
    await vi.waitFor(() => expect(asked('yahoo')).toBe(1))
    page.leave()
    let days!: ReturnType<typeof useMarketBreadth>['days']
    const Host = defineComponent({
      setup() {
        days = useMarketBreadth('tse', 60).days
        return () => null
      },
    })
    const plugins = [[VueQueryPlugin, { queryClient: client }]] as [typeof VueQueryPlugin, object][]
    const breadth = mount(Host, { global: { plugins } })
    await vi.waitFor(() => expect(days.value).toHaveLength(60), { timeout: 5000 })
    expect(asked('yahoo')).toBe(1)
    breadth.unmount()
  })

  it('has its charts at once on coming back, and others for another period', async () => {
    const client = newClient()
    // As many days for either period, so that both are made of the same closes.
    const far: Condition = { feature: 'above-ma', slots: { days: 400 } }
    const first = open({ period: 'w', conditions: [far] }, client)
    await first.done()
    const weeks = first.screen.barsOf('tse:1101')!
    first.leave()

    const back = open({ period: 'w', conditions: [far] }, client)
    // Made again they would be equal, but not the same: that is what one waits for.
    expect(back.screen.barsOf('tse:1101')).toBe(weeks)
    back.change({ period: 'd' })
    await back.done()
    expect(back.screen.barsOf('tse:1101')!.date.length).toBeGreaterThan(weeks.date.length * 4)
    back.leave()
  })

  it('screens the day before while the latest is not out, and says which is missing', async () => {
    late = LAST
    const page = open({ conditions: [above] })
    await page.done()
    expect(page.screen.result.value.date).toBe('2026-12-18')
    expect(page.screen.awaiting.value).toBe(LAST)
    page.leave()
  })

  it('says so when neither can be reached', async () => {
    twseDown = true
    yahoo = 'down'
    const page = open({ conditions: [above] })
    await vi.waitFor(() => expect(page.screen.failed.value).toHaveLength(1), { timeout: 5000 })
    expect(page.screen.failed.value[0]).toMatchObject({ venue: 'tse' })
    page.leave()
  })

  it('judges both exchanges on the same day, by the prices of that day', async () => {
    const dates = DATES
    yahoo = 'down'
    const save = async (venue: 'tse' | 'otc', code: string, close: (date: string) => number) => {
      for (const date of venue === 'otc' ? dates.slice(0, -1) : dates) {
        const column = Float64Array.of(close(date))
        const prices = { open: column, high: column, low: column, close: column }
        const day = { venue, date, codes: [code], ...prices, volume: column, turnover: column }
        await marketDaysDb.saveDay(day, 'final')
      }
    }
    // TWSE's goes up on the 18th and is down again on the 21st, which TPEx does not have yet.
    await save('tse', '1101', (date) => ({ '2026-12-18': 110, '2026-12-21': 50 })[date] ?? 100)
    // Ex-dividend on the 18th: 96 after a reference price of 95 is a rise.
    await save('otc', '6488', (date) => (date === '2026-12-18' ? 96 : 100))
    const span = { from: dates[0]!, to: '2026-12-21' }
    const event = { code: '6488', date: '2026-12-18', before: 100, reference: 95 }
    await marketDaysDb.saveAdjustments('tse', { ...span, events: [] })
    await marketDaysDb.saveAdjustments('otc', { ...span, events: [event] })
    const page = open({ market: 'all', conditions: [{ feature: 'above-ma', slots: { days: 60 } }] })
    await vi.waitFor(() => expect(page.ids()).toEqual(['tse:1101', 'otc:6488']))
    const { date, unknown, rows } = page.screen.result.value
    expect({ date, unknown }).toEqual({ date: '2026-12-18', unknown: 0 })
    // As many as were asked for, though one of TWSE's is not judged.
    expect(page.screen.days.value).toBe(130)
    expect(rows[0]!.close).toBe(110)
    expect(rows[1]!.change).toBeCloseTo(96 / 95 - 1, 10)
    expect(page.screen.behind.value).toBe(true)
    page.leave()
  })
})

describe('what the page of conditions shows before any is picked', () => {
  it('counts a condition by itself, and not where days it takes are missing', async () => {
    const page = open({ conditions: [surge] })
    await page.done()
    expect(page.ids()).toEqual(['tse:1103'])
    expect(page.screen.countOf(above)).toBe(2)
    expect(page.screen.countOf({ feature: 'below-ma', slots: { days: 20 } })).toBe(1)
    // Counted once more after the same with other numbers.
    expect(page.screen.countOf({ feature: 'above-ma', slots: { days: 60 } })).toBe(2)
    expect(page.screen.countOf(above)).toBe(2)
    expect(page.screen.countOf({ feature: 'above-ma', slots: { days: 240 } })).toBeNull()
    page.leave()
  })

  it('counts anew once the ex-dividends are in', async () => {
    let release!: () => void
    eventsGate = new Promise((resolve) => (release = resolve))
    events = [['1102', LAST, 100, 50]]
    listed[1102] = ending(60)
    const page = open({})
    await vi.waitFor(() => expect(page.screen.countOf(above)).toBe(2), { timeout: 5000 })
    release()
    await page.done()
    expect(page.screen.countOf(above)).toBe(3)
    page.leave()
  })

  it('does not count half of both exchanges', async () => {
    const page = open({ market: 'tse' })
    await page.done()
    expect(page.screen.countOf(above)).toBe(2)
    page.change({ market: 'all' })
    expect(page.screen.countOf(above)).toBeUndefined()
    await page.done()
    expect(page.screen.countOf(above)).toBeGreaterThanOrEqual(2)
    page.leave()
  })

  it('goes on showing what there is while a condition has more days fetched', async () => {
    const page = open({})
    await page.done()
    const seen = page.ids()
    const days: (string | null)[] = []
    watch(
      () => page.screen.result.value.date,
      (day) => days.push(day),
      { flush: 'sync' },
    )
    const before = page.screen.daysNeeded.value
    page.change({ conditions: [{ feature: 'above-ma', slots: { days: 240 } }] })
    expect(page.screen.daysNeeded.value).toBeGreaterThan(before)
    await flushPromises()
    await page.done()
    page.change({ conditions: [] })
    await flushPromises()
    await page.done()
    expect(days).not.toContain(null)
    expect(page.ids()).toEqual(seen)
    page.leave()
  })

  it('knows every industry, also those nothing is found in', async () => {
    const page = open({ conditions: [surge] })
    await page.done()
    await vi.waitFor(() =>
      expect(page.screen.industryNames.value).toEqual(new Set(['水泥工業', '食品工業'])),
    )
    expect(page.screen.result.value.industries).toEqual([{ name: '食品工業', count: 1 }])
    page.leave()
  })
})
