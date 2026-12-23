import { describe, expect, it } from 'vitest'

import type { Found } from '@tickside/core/compute/stock-features/find'
import {
  dailyHistory,
  relativeSeries,
  type Series,
} from '@tickside/core/compute/stock-features/history'
import { findFeatures } from '@tickside/core/compute/stock-features/find'
import type { CompanionMoves, RelativeReference } from '@tickside/core/compute/relative-move'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'
import { FOCUS } from '@/features/stock-features/shown'
import { featureText } from '@/features/stock-features/text'

import { changesView, type ChangesInput } from './changes'

const TSMC: InstrumentId = 'tse:2330'
const MEGA: InstrumentId = 'tse:2886'
/** Tuesday 2026-12-22, after the close and before the chips. */
const NOW = new Date('2026-12-22T14:30:00+08:00')
const DAY = 86_400_000

/** Daily bars ending on Monday 12-21, wobbling between 100 and 101. */
const history = (n = 300) =>
  dailyHistory(
    Array.from({ length: n }, (_, i) => {
      const close = 100 + (i % 2)
      const time = (Date.parse('2026-12-21T09:00:00+08:00') - (n - 1 - i) * DAY) / 1000
      return { time, open: close, high: close, low: close, close, volume: 100 }
    }),
    [],
    'Asia/Taipei',
  )!

const quote = (id: InstrumentId, name: string, more: Partial<Quote> = {}): Quote => ({
  id,
  name,
  price: 100,
  prevClose: 101,
  open: 100,
  high: 100,
  low: 100,
  volume: 100,
  limitUp: null,
  limitDown: null,
  bids: [],
  asks: [],
  time: Date.parse('2026-12-22T13:30:00+08:00'),
  ...more,
})

/** Nine days of foreign trading ending on `last`. */
const foreign = (last: string, nets: readonly number[]): Series<'institutional'> => ({
  date: nets.map((_, i) =>
    new Date(Date.parse(last) - (nets.length - 1 - i) * DAY).toISOString().slice(0, 10),
  ),
  foreign: nets,
  trust: nets.map(() => 0),
})
/** Sold after eight days of buying. */
const turned = (last: string) => foreign(last, [-9, 5, 6, 4, 7, 5, 6, 5, 6, -6])
const chip = (
  id: InstrumentId,
  data: Series<'institutional'> | null | undefined,
  failed = false,
) => ({ id, dataset: 'institutional' as const, data, failed })

const view = (input: Partial<ChangesInput> = {}) =>
  changesView({
    ids: [TSMC, MEGA],
    quotes: { [TSMC]: quote(TSMC, '台積電'), [MEGA]: quote(MEGA, '兆豐金') },
    histories: { [TSMC]: history(), [MEGA]: history() },
    priceStates: [{ ids: [TSMC, MEGA], pending: false, failed: false }],
    chips: [],
    relatives: {},
    companions: {},
    relativeStates: [],
    held: new Set(),
    isOpen: () => false,
    isListed: () => true,
    quotesPending: false,
    calendars: { tse: new Set(), otc: new Set(), fut: new Set(), us: new Set() },
    now: NOW,
    ...input,
  })

const PEERS = Array.from({ length: 6 }, (_, i): InstrumentId => `tse:900${i}`)
/** Moves half with the market and half with its peers; 0.5% a day is its own. */
const shared: RelativeReference = {
  index: 'tse:t00',
  sector: '金融業',
  peers: PEERS,
  bases: [{ date: '2026-12-21', market: 0.5, peers: 0.5, deviation: 0.005 }],
  last: null,
}
const moved = (market: number, peers: number): CompanionMoves =>
  Object.fromEntries(
    ['tse:t00' as const, ...PEERS].map((id) => [
      id,
      { date: '2026-12-22', ratio: id === 'tse:t00' ? market : peers },
    ]),
  )
/** Closes of `price` after 101. */
const both = (tsmc: number, mega: number, more: Partial<ChangesInput> = {}) =>
  view({
    quotes: {
      [TSMC]: quote(TSMC, '台積電', { price: tsmc, high: tsmc, low: tsmc }),
      [MEGA]: quote(MEGA, '兆豐金', { price: mega, high: mega, low: mega }),
    },
    relatives: { [TSMC]: shared, [MEGA]: shared },
    relativeStates: [{ ids: [TSMC, MEGA], pending: false, failed: false }],
    ...more,
  })
/** 台積電 up 5% on its own, with the comparison in this state. */
const large = (state: { pending: boolean; failed: boolean }) =>
  both(106, 100, { relatives: {}, relativeStates: [{ ids: [TSMC], ...state }] })
const order = (input: Partial<ChangesInput>) =>
  view(input).stocks.map(({ name, held }) => [name, held])

/** Both open 5% lower. */
const gapDown = (companions: CompanionMoves, open: boolean) =>
  both(95.95, 95.95, { companions, isOpen: () => open })

const DAYS = 300
/** Closes ending on Monday 12-21. */
const closing = (closeOf: (n: number) => number) =>
  dailyHistory(
    Array.from({ length: DAYS }, (_, i) => {
      const close = closeOf(DAYS - 1 - i)
      const time = (Date.parse('2026-12-21T09:00:00+08:00') - (DAYS - 1 - i) * DAY) / 1000
      return { time, open: close, high: close, low: close, close, volume: 100 }
    }),
    [],
    'Asia/Taipei',
  )!
const titles = (price: number, closeOf: (n: number) => number) =>
  (
    view({
      ids: [TSMC],
      quotes: { [TSMC]: quote(TSMC, '台積電', { price, high: price, low: price }) },
      histories: { [TSMC]: closing(closeOf) },
    }).stocks[0]?.rows ?? []
  ).map((row) => row.title)
const wobbling = (n: number) => 100 + (n % 2)

const slowRise = (n: number) => 100 - n * 0.01

const chipRows = (last: string) =>
  view({ chips: [chip(TSMC, turned(last))] }).stocks.flatMap(({ rows: all }) => all)

const highDetail = (rescales: { date: string; factor: number }[]) =>
  view({
    ids: [TSMC],
    quotes: { [TSMC]: quote(TSMC, '台積電', { price: 103, high: 103 }) },
    histories: { [TSMC]: { ...closing(wobbling), rescales } },
  }).stocks[0]!.rows.find((row) => row.title === '創一年新高')!.detail

describe('changesView', () => {
  it('has nothing for an ordinary day, and says it is done checking', () => {
    expect(view()).toEqual({
      day: '2026-12-22',
      isToday: true,
      stocks: [],
      following: [],
      checking: false,
      gaps: [],
      priceOnly: false,
      notYet: [],
    })
  })

  it('puts the rarest change first, among a stock’s own and among the stocks', () => {
    const result = view({
      quotes: {
        [TSMC]: quote(TSMC, '台積電', { volume: 270 }),
        [MEGA]: quote(MEGA, '兆豐金', { high: 101.5, volume: 300 }),
      },
    })
    expect(result.stocks.map(({ name, rows }) => [name, rows[0]!.brief])).toEqual([
      ['兆豐金', '創一年新高'],
      ['台積電', '量 2.7 倍'],
    ])
    expect(result.stocks[0]!.rows.map((row) => row.brief)).toEqual(['創一年新高', '量 3.0 倍'])
  })

  describe('against the market and the sector', () => {
    it('tells the stock that went its own way from the one that fell with the rest', () => {
      const result = both(103.02, 97.97, { companions: moved(-0.02, -0.03) })
      expect(result.stocks.map(({ name }) => name)).toEqual(['台積電'])
      expect(result.stocks[0]!.rows[0]).toMatchObject({
        brief: '逆勢漲 2.00%',
        title: '逆勢漲 2.00%',
        detail:
          '大盤跌 2.00%，金融業同族群跌 3.00%\n照它平常的反應大約會跌 2.5%，這次差距是平常的 9.0 倍',
      })
      // 兆豐金 made a year's low, as its sector's fall alone would have made it.
      expect(result.following).toMatchObject([{ name: '兆豐金', rows: [{ brief: '創一年新低' }] }])
    })

    it('says a stock left behind by a rise is weak, though it rose', () => {
      const result = both(101, 101.303, { companions: moved(0.02, 0.03) })
      expect(result.stocks.find(({ id }) => id === MEGA)!.rows[0]!.brief).toBe('只漲 0.30%')
      expect(result.stocks.find(({ id }) => id === TSMC)!.rows[0]!.brief).toBe('平盤 平常會漲')
    })

    it('keeps a stock with a change of its own out of the followers', () => {
      const result = both(101, 97.97, {
        companions: moved(-0.02, -0.03),
        chips: [chip(MEGA, turned('2026-12-22'))],
      })
      expect(result.following).toEqual([])
      expect(result.stocks.find(({ id }) => id === MEGA)!.rows).toHaveLength(2)
    })

    it('holds a large move back until it can be compared, and says when it cannot', () => {
      const briefs = (result: ReturnType<typeof large>) =>
        result.stocks.flatMap(({ rows }) => rows.map((row) => row.brief))
      const waiting = large({ pending: true, failed: false })
      expect(waiting.checking).toBe(true)
      expect(briefs(waiting)).toEqual(['創一年新高'])
      const alone = large({ pending: false, failed: true })
      expect(alone.gaps).toEqual(['大盤或同族群沒讀到，漲跌只和自己比：台積電'])
      expect(briefs(alone)).toContain('漲 4.95%')
    })

    it('waits for the companions’ first move of the day rather than call a gap down its own', () => {
      const yesterday = Object.fromEntries(
        Object.entries(moved(0.01, 0.01)).map(([id, move]) => [
          id,
          { ...move!, date: '2026-12-21' },
        ]),
      )
      const briefs = (result: ReturnType<typeof gapDown>) =>
        result.stocks
          .filter(({ id }) => id === TSMC)
          .flatMap(({ rows }) => rows.map((row) => row.brief))
      const first = gapDown(yesterday, true)
      expect(first).toMatchObject({ checking: true, gaps: [] })
      expect(briefs(first)).not.toContain('跌 5.00%')
      expect(gapDown(moved(-0.05, -0.05), true)).toMatchObject({ checking: false, stocks: [] })
      // Still none after the close: said, not awaited forever.
      const after = gapDown(yesterday, false)
      expect(after.checking).toBe(false)
      expect(after.gaps).toEqual(['大盤或同族群沒讀到，漲跌只和自己比：台積電、兆豐金'])
      expect(briefs(after)).toContain('跌 5.00%')
    })
  })

  it('tells what the user holds first, but not yesterday’s before today’s', () => {
    const quotes = {
      [TSMC]: quote(TSMC, '台積電', { volume: 270 }),
      [MEGA]: quote(MEGA, '兆豐金', { high: 101.5 }),
    }
    expect(order({ quotes, held: new Set([TSMC]) })).toEqual([
      ['台積電', true],
      ['兆豐金', false],
    ])
    expect(
      order({
        quotes: { ...quotes, [TSMC]: quote(TSMC, '台積電') },
        chips: [chip(TSMC, turned('2026-12-21'))],
        held: new Set([TSMC]),
      }),
    ).toEqual([
      ['兆豐金', false],
      ['台積電', true],
    ])
  })

  it('tells the chips of the evening before, dated: they came out after its close', () => {
    const result = view({ chips: [chip(TSMC, turned('2026-12-21'))] })
    expect(result.stocks).toMatchObject([
      {
        name: '台積電',
        rows: [{ earlier: true, date: '2026-12-21', target: 'institutional' }],
      },
    ])
    expect(result.notYet).toEqual(['今天的法人 17:30 後公布，還沒算進來'])
  })

  it('does not put a stock with chips of its own among those that went with the market', () => {
    const fell = { companions: moved(-0.02, -0.03) }
    expect(both(101, 97.97, fell).following).toHaveLength(1)
    const result = both(101, 97.97, { ...fell, chips: [chip(MEGA, turned('2026-12-21'))] })
    expect(result.following).toEqual([])
    const mega = result.stocks.find(({ id }) => id === MEGA)!
    expect(mega.rows).toHaveLength(2)
    // What put it there, not the low it made with the rest.
    expect(mega.brief).toMatchObject({ brief: '外資轉賣超', date: '2026-12-21' })
  })

  it('counts chips of the day the prices are of', () => {
    const result = view({
      chips: [chip(TSMC, turned('2026-12-22'))],
      now: new Date('2026-12-22T18:00:00+08:00'),
    })
    expect(result.notYet).toEqual([])
    expect(result.stocks[0]).toMatchObject({
      rows: [{ earlier: false, brief: '外資轉賣超', date: null }],
    })
  })

  it('does not pass off what is missing as nothing having changed', () => {
    expect(view({ chips: [chip(TSMC, undefined)] }).checking).toBe(true)
    expect(view({ chips: [chip(TSMC, undefined, true)] })).toMatchObject({
      checking: false,
      gaps: ['法人或融資沒讀到：台積電'],
    })
    const states = (state: { pending: boolean; failed: boolean }) => ({
      histories: {},
      priceStates: [{ ids: [TSMC, MEGA], ...state }],
    })
    expect(view(states({ pending: true, failed: false }))).toMatchObject({
      checking: true,
      gaps: [],
    })
    expect(view(states({ pending: false, failed: true })).gaps).toEqual([
      '價格的歷史沒讀到：台積電、兆豐金',
    ])
    expect(view({ histories: { [TSMC]: history() } }).gaps).toEqual([
      '沒有可以比對的價格歷史：兆豐金',
    ])
  })

  it('names a security the quotes came back without, instead of checking forever', () => {
    const quotes = { [TSMC]: quote(TSMC, '台積電') }
    expect(view({ quotes, quotesPending: true })).toMatchObject({ checking: true, gaps: [] })
    // Delisted: no quote will come.
    expect(view({ quotes })).toMatchObject({ checking: false, gaps: ['查不到報價：2886'] })
  })

  it('says when chips are overdue, not that nothing changed', () => {
    const result = view({
      chips: [chip(TSMC, foreign('2026-12-21', [1, -1]))],
      now: new Date('2026-12-22T17:40:00+08:00'),
    })
    expect(result).toMatchObject({ notYet: [], gaps: ['最新一天的法人還沒拿到：台積電'] })
  })

  describe('a day that is not today’s', () => {
    // 台積電 fell 15% on its last day with a trade, Monday 12-21; no trade since.
    const fell = dailyHistory(
      Array.from({ length: 300 }, (_, i) => {
        const close = i === 299 ? 85 : 100 + (i % 2)
        const time = (Date.parse('2026-12-21T09:00:00+08:00') - (299 - i) * DAY) / 1000
        return { time, open: close, high: close, low: close, close, volume: 100 }
      }),
      [],
      'Asia/Taipei',
    )!
    const untraded = {
      ids: [TSMC],
      quotes: { [TSMC]: quote(TSMC, '台積電', { price: null, high: null, low: null, time: 0 }) },
      histories: { [TSMC]: fell },
    }

    it('does not tell the last trade’s changes again while there is no trade', () => {
      const result = view({ ...untraded, now: new Date('2026-12-22T10:30:00+08:00') })
      expect(result).toMatchObject({
        stocks: [],
        gaps: [],
        notYet: ['還沒有成交：台積電'],
      })
    })

    it('before the open speaks of the day before, by its date', () => {
      const result = view({ ...untraded, now: new Date('2026-12-22T08:00:00+08:00') })
      expect(result).toMatchObject({
        day: '2026-12-21',
        isToday: false,
        stocks: [{ id: TSMC }],
        gaps: [],
      })
    })

    it('on a weekend speaks of Friday', () => {
      expect(view({ now: new Date('2026-12-26T12:00:00+08:00') })).toMatchObject({
        day: '2026-12-25',
        isToday: false,
      })
    })

    it('dates a US stock’s last session beside Taiwan’s today', () => {
      const NVDA: InstrumentId = 'us:NVDA'
      const result = view({
        ids: [TSMC, NVDA],
        quotes: {
          [TSMC]: quote(TSMC, '台積電'),
          [NVDA]: quote(NVDA, '輝達', {
            high: 101.5,
            time: Date.parse('2026-12-21T16:00:00-05:00'),
          }),
        },
        histories: { [TSMC]: history(), [NVDA]: history() },
      })
      expect(result).toMatchObject({ day: '2026-12-22', isToday: true })
      expect(result.stocks[0]!.rows[0]).toMatchObject({ brief: '創一年新高', date: '2026-12-21' })
    })
  })

  describe('news, not states', () => {
    it('tells a new high once in twenty days', () => {
      expect(titles(103, wobbling)).toContain('創一年新高')
      expect(titles(103, (n) => (n === 19 ? 102 : wobbling(n)))).not.toContain('創一年新高')
      expect(titles(103, (n) => (n === 20 ? 102 : wobbling(n)))).toContain('創一年新高')
    })

    it('tells crossing an average on that day alone', () => {
      expect(titles(90, slowRise)).toContain('跌破季線')
      expect(titles(90, (n) => (n === 0 ? 90 : slowRise(n)))).not.toContain('跌破季線')
    })

    it('drops chips older than the session before', () => {
      expect(chipRows('2026-12-21')).toHaveLength(1)
      expect(chipRows('2026-12-18')).toEqual([])
    })

    it('says when the price to pass is not the one on the chart', () => {
      expect(highDetail([])).toBe('先前最高 101.00')
      expect(highDetail([{ date: '2026-10-01', factor: 0.98 }])).toMatch(/（還原除權息後）$/)
    })
  })

  it('says why an ex-dividend day has no price changes', () => {
    const ex = quote(TSMC, '台積電', {
      price: 92,
      low: 92,
      prevClose: 101,
      limitUp: 111,
      limitDown: 84,
    })
    const result = view({ quotes: { [TSMC]: ex, [MEGA]: quote(MEGA, '兆豐金') } })
    expect(result.stocks).toEqual([])
    expect(result.gaps).toEqual(['除權息或股本變動，等參考價公布才能比對價格：台積電'])
  })
})

/** A move beside its market's and what it usually makes of the two. */
const moveText = (
  ratio: number,
  market: number | null,
  expected: number,
  peers: number | null = null,
) => {
  const against = {
    market,
    expected,
    excess: ratio - expected,
    index: 'tse:t00' as const,
    sector: peers === null ? null : '半導體業',
    peers,
    times: 3,
  }
  const relative = relativeSeries('2026-12-22', ratio, against)
  return featureText(findFeatures({ relative }, FOCUS)[0]!, { against })
}
const found = (over: Partial<Found>): Found => ({
  id: '',
  rank: 0,
  name: '',
  side: 'none',
  family: '',
  slots: {},
  date: '2026-12-22',
  isNew: true,
  facts: [],
  ...over,
})

describe('featureText', () => {
  it('marks what can still change while the market trades', () => {
    const cross = found({ id: 'ma-cross-down', name: '跌破月線', slots: { days: 20, held: 10 } })
    expect(featureText(cross, { open: true })).toEqual({
      brief: '盤中跌破月線',
      title: '盤中跌破月線',
      detail: '之前至少 10 天都在月線（20 日均線）之上',
    })
    expect(featureText(cross).brief).toBe('跌破月線')
  })

  it('says a fall as a size, without a second minus', () => {
    const fall = found({
      id: 'big-fall',
      family: 'move',
      facts: [
        { label: '', metric: 'change', unit: 'ratio', value: -0.1504 },
        { label: '', metric: 'change-times', unit: 'times', value: -4.21 },
      ],
    })
    expect(featureText(fall)).toEqual({
      brief: '跌 15.04%',
      title: '跌 15.04%',
      detail: '它平常一天漲跌約 3.6%，這次是 4.2 倍',
    })
  })

  it('names the run the other way that a turn ended', () => {
    const [turn] = findFeatures({ institutional: turned('2026-12-22') }, FOCUS)
    expect(featureText(turn!)).toEqual({
      brief: '外資轉賣超',
      title: '外資轉賣超 6 張',
      detail: '之前連續買超 8 天',
    })
  })

  it('tells one without wording of its own by its name and figures', () => {
    const added = found({
      id: 'added-later',
      name: '新的特徵',
      facts: [
        { label: '連續', metric: 'x', unit: 'weeks', value: -4 },
        { label: '占比', metric: 'y', unit: 'ratio', value: 0.123 },
        { label: '沒有', metric: 'z', unit: 'lots', value: null },
      ],
    })
    expect(featureText(added)).toMatchObject({ title: '新的特徵', detail: '連續 4 週，占比 12.3%' })
  })

  it('words a move by how it differs from the usual one, in either direction', () => {
    expect(moveText(0.05, 0.01, 0.01).title).toBe('漲 5.00% 特別強')
    expect(moveText(-0.05, -0.01, -0.01).title).toBe('跌 5.00% 特別弱')
    expect(moveText(0.01, 0.03, 0.04).title).toBe('只漲 1.00%')
    expect(moveText(-0.01, -0.03, -0.04).title).toBe('只跌 1.00%')
    expect(moveText(0, -0.03, -0.03).title).toBe('平盤 平常會跌')
    expect(moveText(-0.02, 0.01, 0.01).title).toBe('逆勢跌 2.00%')
    // The market barely moved: nothing to go against.
    expect(moveText(-0.02, 0.001, 0.001).title).toBe('跌 2.00% 特別弱')
  })

  it('does not call a move against the market when it is the usual one', () => {
    // An inverse ETF rises with a falling market, and falls with a rising one.
    expect(moveText(0.0719, -0.0623, 0.064).title).toBe('漲 7.19% 特別強')
    expect(moveText(0.0153, 0.0062, -0.007).title).toBe('反而漲 1.53%')
    expect(moveText(0, 0.02, -0.02).title).toBe('平盤 平常會跌')
    // Its sector fell while the market rose.
    expect(moveText(-0.05, 0.01, -0.02, -0.03).title).toBe('跌 5.00% 特別弱')
  })

  it('names only the peers for the stock its index is not compared with', () => {
    expect(moveText(0.03, null, -0.01, -0.01)).toMatchObject({
      title: '逆勢漲 3.00%',
      detail: '半導體業同族群跌 1.00%\n照它平常的反應大約會跌 1.0%，這次差距是平常的 3.0 倍',
    })
  })
})
