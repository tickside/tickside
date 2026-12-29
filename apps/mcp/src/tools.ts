import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'

import {
  looksLikeTicker,
  mergeSearchResults,
  normalizeQuery,
  type DirectoryEntry,
} from '@tickside/core/domain/directory'
import {
  isIndex,
  isInstrumentId,
  venueOf,
  type InstrumentId,
  type Venue,
} from '@tickside/core/domain/instrument'
import { MARKETS, zonedClock, type HolidayCalendar } from '@tickside/core/domain/market'
import { CHIP_HISTORY_MAX_DAYS } from '@tickside/core/data/sources/yahoo/chips'
import { FUNDAMENTAL_PARTS } from '@tickside/core/services/fundamentals'
import { listingVenueOf } from '@tickside/core/domain/market-day'
import { tradingFlagsOn } from '@tickside/core/compute/trading-flags'
import {
  isTaiwanTradingDate,
  previousTaiwanTradingDate,
  PUBLISHED_BY,
} from '@tickside/core/domain/publication'
import {
  LISTING_VENUES,
  type DayChanges,
  type ListingVenue,
} from '@tickside/core/domain/market-day'
import type { Quote } from '@tickside/core/domain/quote'
import { fillFromDay } from '@tickside/core/compute/previous-session'
import { SECTORS } from '@tickside/core/domain/sectors'
import { STOCK_GROUP_NAMES, type StockGroupKind } from '@tickside/core/domain/stock-groups'
import type { CmoneyGroupKind } from '@tickside/core/data/sources/cmoney/groups'
import { cmoneyMemberIds } from '@tickside/core/services/cmoney-groups'

import { describeError, type MarketData, type QuoteBatch } from './market-data'
import { dateInZone, isoInZone } from './time'
import {
  adjustedCandles,
  candlesView,
  PRICE_NOTES,
  fallbackView,
  flagsView,
  fundamentalsView,
  conceptsOfView,
  GROUP_KIND_NAMES,
  CMONEY_FAMILY_NAMES,
  cmoneyListView,
  cmoneyRankingView,
  groupListView,
  groupMembersView,
  yahooRankingView,
  INDICATORS,
  instrumentView,
  marketStatusView,
  distributionHistoryView,
  institutionalHistoryView,
  majorHolderView,
  optionsStructureView,
  putCallHistoryView,
  overviewView,
  derivativesView,
  stockChipsView,
  quoteView,
  rankingView,
  tradeSnapshotsView,
  volumeProfileView,
  PRE_OPEN_NOTE,
  type PreviousSession,
} from './views'

const PERIODS = ['1m', '5m', '15m', '30m', '60m', 'd', 'w', 'm'] as const
const RANKINGS = [
  'gainers',
  'losers',
  'volume',
  'turnover',
  'amplitude',
  'foreign',
  'trust',
  'dealer',
] as const
const VENUES: readonly Venue[] = ['tse', 'otc', 'fut', 'us']

const ID_HELP =
  '商品代號格式為 `venue:code`：上市 `tse:2330`、上櫃 `otc:6488`、加權指數 `tse:t00`、櫃買指數 `otc:o00`、台指期近月 `fut:WTX&`、美股 `us:AAPL`。也接受單純的台股代號（例如 `2330`）。不確定時先用 search_instruments。'

const READ_ONLY = { readOnlyHint: true, openWorldHint: true } as const

type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean }

const ok = (value: unknown): ToolResult => ({
  content: [{ type: 'text', text: JSON.stringify(value, null, 2) }],
})
const fail = (message: string): ToolResult => ({
  content: [{ type: 'text', text: message }],
  isError: true,
})

/** Upstream failures become tool errors the model can read, not protocol errors. */
async function run(task: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await task()
  } catch (error) {
    return fail(`資料來源失敗：${describeError(error)}`)
  }
}

/** Why a code or name may be missing from the directory though it exists; `null` when complete. */
async function directoryNote(data: MarketData): Promise<string | null> {
  const gaps = await data.directoryGaps()
  if (gaps.length === 0) return null
  const markets = gaps.map((g) => (g === 'twse' ? '上市' : '上櫃')).join('與')
  const prefixes = gaps.map((g) => (g === 'twse' ? '`tse:代號`' : '`otc:代號`')).join('或')
  return `${markets}的證券清單這次沒有取得，找不到不代表代號不存在：請直接用 ${prefixes} 查詢，或幾分鐘後再試。`
}

/**
 * `tse:2330` as is; a bare code (`2330`, `WTX&`) by exact code match in the directory. `note` is
 * set when some are unknown while an exchange's list is missing.
 */
export async function resolveIds(
  inputs: readonly string[],
  data: MarketData,
): Promise<{ ids: InstrumentId[]; unknown: string[]; note: string | null }> {
  const ids: InstrumentId[] = []
  const unknown: string[] = []
  let entries: readonly DirectoryEntry[] | null = null
  for (const raw of inputs) {
    const input = raw.trim()
    if (isInstrumentId(input)) {
      ids.push(input)
      continue
    }
    entries ??= await data.directory()
    const q = normalizeQuery(input)
    const match = entries.find((entry) => normalizeQuery(entry.code) === q)
    if (match) ids.push(match.id)
    else unknown.push(raw)
  }
  return {
    ids: [...new Set(ids)],
    unknown,
    note: unknown.length > 0 ? await directoryNote(data) : null,
  }
}

const notFound = ({ unknown, note }: { unknown: string[]; note: string | null }) =>
  fail(`找不到商品：${unknown.join('、')}。${note ?? ''}${ID_HELP}`)

/** One listed or OTC security (stock or ETF), or the tool's error for anything else. */
async function listedSecurity(
  input: string,
  data: MarketData,
  what = '集保資料',
): Promise<InstrumentId | ToolResult> {
  const found = await resolveIds([input], data)
  const id = found.ids[0]
  if (!id) return notFound(found)
  const venue = venueOf(id)
  if ((venue !== 'tse' && venue !== 'otc') || isIndex(id)) {
    return fail(`${id} 沒有${what}：只有上市、上櫃的個股與 ETF 有。`)
  }
  return id
}

type GroupKind = 'sector' | StockGroupKind
/** CMoney's families in the order a shared name resolves to. */
const CMONEY_FAMILIES: readonly CmoneyGroupKind[] = ['concept', 'industry', 'conglomerate']
const GROUP_KINDS: readonly GroupKind[] = ['sector', 'concept', 'conglomerate', 'electronics']
const namesOf = (kind: GroupKind): readonly string[] =>
  kind === 'sector' ? [...new Set(SECTORS.map((s) => s.name))] : STOCK_GROUP_NAMES[kind]

/**
 * The tool error for a name not in the kind's list: the kinds that do have it (a forgotten `kind`
 * defaults to sector), then this kind's names that contain it or it contains.
 */
function unknownGroup(kind: GroupKind, name: string): string {
  const q = normalizeQuery(name)
  const elsewhere = GROUP_KINDS.filter(
    (k) => k !== kind && namesOf(k).some((n) => normalizeQuery(n) === q),
  )
  const near = namesOf(kind).filter((n) => {
    const m = normalizeQuery(n)
    return m.includes(q) || q.includes(m)
  })
  return `找不到「${name}」（kind: ${kind}）。${
    elsewhere.length > 0 ? `其他分類有這個名稱，請改帶 kind: ${elsewhere.join(' 或 ')}。` : ''
  }${near.length > 0 ? `相近的名稱：${near.slice(0, 10).join('、')}。` : ''}不帶 name 可以列出所有名稱。`
}

/**
 * Before the open of a Taiwan trading day: the trading day before it, which is the latest with
 * trades. `null` at any other time.
 */
function beforeTaiwanOpen(at: Date, holidays: HolidayCalendar): string | null {
  const { date, minutes } = zonedClock(at, MARKETS.tse.timeZone)
  const [session] = MARKETS.tse.sessions
  return session && minutes < session.open && isTaiwanTradingDate(date, holidays)
    ? previousTaiwanTradingDate(date, holidays)
    : null
}

/** Trading days looked back for one with closes: closures no calendar has (typhoons) are short. */
const CLOSES_LOOKBACK = 4

/**
 * A group's members as of the previous trading day when asked before the open, when Yahoo has
 * cleared some or all of their prices: from the exchanges' closing tables, asked only for the
 * markets that have a member without a price. A day no exchange has closes for was a closure the
 * calendar does not know, so the day before it is asked. `null` when it is not before the open.
 */
async function previousSession(
  quotes: readonly Quote[],
  at: Date,
  holidays: HolidayCalendar,
  data: MarketData,
): Promise<(PreviousSession & { quotes: Quote[] }) | null> {
  const expected = beforeTaiwanOpen(at, holidays)
  if (expected === null) return null
  const venues = LISTING_VENUES.filter((venue) =>
    quotes.some((q) => q.price === null && venueOf(q.id) === venue),
  )
  let date = expected
  for (let tries = 0; venues.length > 0 && tries < CLOSES_LOOKBACK; tries++) {
    const days: Partial<Record<ListingVenue, DayChanges>> = {}
    const failed: PreviousSession['failed'] = []
    let empty = 0
    await Promise.all(
      venues.map(async (venue) => {
        try {
          const day = await data.dayChanges(venue, date)
          if (day) {
            days[venue] = day
            return
          }
          empty += 1
          failed.push({ market: venue, reason: `交易所沒有 ${date} 的收盤表` })
        } catch (error) {
          failed.push({ market: venue, reason: describeError(error) })
        }
      }),
    )
    if (empty < venues.length) return { date, failed, ...fillFromDay(quotes, days) }
    date = previousTaiwanTradingDate(date, holidays)
  }
  // No table asked for, or none found: the quotes not cleared yet say which day they are of. A
  // time of today is a fallback snapshot's, not a trade's.
  const today = dateInZone(at.getTime(), MARKETS.tse.timeZone)
  const seen = quotes
    .filter((q) => q.price !== null && q.time > 0)
    .map((q) => dateInZone(q.time, MARKETS.tse.timeZone))
    .filter((d) => d < today)
    .toSorted((x, y) => y.localeCompare(x))[0]
  const failed = venues.map((market) => ({
    market,
    reason: `交易所沒有 ${expected} 與之前幾個交易日的收盤表`,
  }))
  return { date: seen ?? expected, failed, ...fillFromDay(quotes, {}) }
}

const EMPTY_BATCH: QuoteBatch = { quotes: {}, failed: [], fallbacks: [] }

const isTaiwanSecurity = (id: InstrumentId) =>
  (venueOf(id) === 'tse' || venueOf(id) === 'otc') && !isIndex(id)

export async function holidaysFor(
  data: Pick<MarketData, 'holidays'>,
  venue: Venue,
  now: Date,
): Promise<HolidayCalendar> {
  const year = Number(dateInZone(now.getTime(), MARKETS[venue].timeZone).slice(0, 4))
  return data.holidays(venue, year)
}

export function registerTools(server: McpServer, data: MarketData, now: () => Date): void {
  server.registerTool(
    'search_instruments',
    {
      title: '搜尋商品',
      description:
        '用代號或名稱搜尋台股（上市、上櫃、ETF、指數）、台指期與美股，回傳可以給其他工具用的 id。名稱可用中文（例如「台積電」）。美股代號會查 Yahoo。',
      inputSchema: {
        query: z.string().min(1).max(40).describe('代號或名稱，例如 2330、台積電、台指期、AAPL'),
        limit: z.number().int().min(1).max(20).default(10),
      },
      annotations: READ_ONLY,
    },
    ({ query, limit }) =>
      run(async () => {
        const entries = await data.directory()
        const remote = looksLikeTicker(query) ? await data.searchUs(query).catch(() => []) : []
        const results = mergeSearchResults(entries, remote, query, limit)
        const note = await directoryNote(data)
        return ok({
          query,
          results: results.map(instrumentView),
          ...(note ? { directoryNote: note } : {}),
        })
      }),
  )

  server.registerTool(
    'get_quotes',
    {
      title: '即時報價',
      description: `一次查 1 到 50 檔的報價：價格、漲跌、漲跌幅（百分比）、開高低、成交量、漲跌停、五檔與市場狀態（盤中、日盤、夜盤、未開盤、收盤、休市）。台股、期貨與美股都來自 Yahoo（台股盤中近即時，Yahoo 失敗時改用證交所 MIS；美股延遲約 15 分鐘）。priceDate 是 price 所屬的交易日，change 與 prevClose 都以那一天為準；台股開盤前的意義另見結果裡的 preOpenNote。美股在正規時段以外另附 extendedHours：盤前、盤後或夜間的最後成交（來自 Nasdaq），漲跌相對最近一次正規收盤；其他欄位仍是正規時段的值。台股被證交所或櫃買列為注意股、處置股時附 flags：attention 是注意公告（tickside 在公告日與下一個交易日都列出，這是本工具的慣例，交易所沒有規定注意期間；公告在收盤後傍晚才公布），disposition 是處置期間、措施與撮合間隔（分鐘），尚未開始的處置也會列出。attentionWarning 是交易所的「注意累計次數可能達處置標準」預告：下一個交易日再被注意就會處置（同樣在名單日與下一個交易日列出）。${ID_HELP}`,
      inputSchema: {
        ids: z.array(z.string()).min(1).max(50).describe('商品 id 或台股代號'),
      },
      annotations: READ_ONLY,
    },
    ({ ids: inputs }) =>
      run(async () => {
        const at = now()
        const { ids, unknown, note: unknownNote } = await resolveIds(inputs, data)
        // 注意、處置 only concern Taiwan securities; a failure must not hide the quotes.
        const flagged = ids.filter((id) => isTaiwanSecurity(id))
        const [batch, notices] = await Promise.all([
          ids.length > 0 ? data.quotes(ids) : EMPTY_BATCH,
          flagged.length > 0
            ? data.tradingNotices().catch((error: unknown) => describeError(error))
            : null,
        ])
        const calendars = new Map<Venue, HolidayCalendar>()
        for (const venue of new Set(ids.map(venueOf))) {
          calendars.set(venue, await holidaysFor(data, venue, at))
        }
        const clock = zonedClock(at, 'Asia/Taipei')
        const twHolidays = calendars.get('tse') ?? calendars.get('otc')
        const flags =
          notices && typeof notices !== 'string'
            ? tradingFlagsOn(notices, clock.date, twHolidays)
            : null
        // Before the evening's announcements, flags only reach the previous trading day's.
        const todayPending =
          flagged.length > 0 &&
          isTaiwanTradingDate(clock.date, twHolidays) &&
          clock.minutes < PUBLISHED_BY.notices
        const flagFailures =
          typeof notices === 'string'
            ? [{ markets: ['tse', 'otc'], reason: notices }]
            : (notices?.failed ?? [])
                .filter((f) => flagged.some((id) => venueOf(id) === f.market))
                .map((f) => ({ markets: [f.market], reason: f.reason }))
        const warningFailures =
          notices && typeof notices !== 'string'
            ? notices.warningLists.filter(
                (l) => l.failed && flagged.some((id) => venueOf(id) === l.market),
              )
            : []
        // Rows of the lists that could not be read (ADR 0022): about one of the ids asked, or with
        // no code read, about any of their market's.
        const unreadFlags =
          notices && typeof notices !== 'string'
            ? notices.unread.filter((row) =>
                row.id === undefined
                  ? flagged.some((id) => venueOf(id) === row.market)
                  : flagged.includes(row.id),
              )
            : []
        const failedIds = new Set(batch.failed.flatMap((f) => f.ids))
        const fromFallback = new Set(batch.fallbacks.flatMap((f) => f.ids))
        const preOpen = twHolidays !== undefined && beforeTaiwanOpen(at, twHolidays) !== null
        const quotes = ids.flatMap((id) => {
          const quote = batch.quotes[id]
          return quote
            ? [
                {
                  ...quoteView(quote, at, calendars.get(venueOf(id)), fromFallback.has(id)),
                  ...flagsView(flags?.get(id)),
                },
              ]
            : []
        })
        const missing = ids.filter((id) => !batch.quotes[id] && !failedIds.has(id))
        return ok({
          asOf: isoInZone(at.getTime(), 'Asia/Taipei'),
          quotes,
          ...(preOpen ? { preOpenNote: PRE_OPEN_NOTE } : {}),
          ...(unknown.length > 0 ? { unknownInputs: unknown } : {}),
          ...(unknownNote ? { unknownInputsNote: unknownNote } : {}),
          ...(missing.length > 0
            ? {
                noQuote: missing,
                noQuoteNote: '來源沒有回傳這些 id 的報價：代號可能不存在，或尚無資料。',
              }
            : {}),
          ...(batch.failed.length > 0 ? { failedSources: batch.failed } : {}),
          ...(todayPending
            ? {
                flagsNote: `今天（${clock.date}）的注意、處置公告在收盤後傍晚才公布，flags 只含前一個交易日以前的公告；今天是否被列入，晚上再查。`,
              }
            : {}),
          ...(flagFailures.length > 0
            ? {
                flagsUnavailable: flagFailures,
                flagsUnavailableNote:
                  '這些市場的注意、處置名單沒有取得：沒有 flags 不代表沒有被注意或處置。',
              }
            : {}),
          ...(warningFailures.length > 0
            ? {
                attentionWarningUnavailable: warningFailures.map((l) => ({
                  market: l.market,
                  reason: l.failed,
                })),
                attentionWarningUnavailableNote:
                  '這些市場的注意累計名單沒有取得：沒有 attentionWarning 不代表不在名單上；注意、處置不受影響。',
              }
            : {}),
          ...(unreadFlags.length > 0
            ? {
                flagsUnread: unreadFlags.map((row) => ({
                  market: row.market,
                  list: row.list,
                  ...(row.id ? { id: row.id } : {}),
                  reason: row.reason,
                })),
                flagsUnreadNote:
                  '名單中有這些列讀不懂，已略過、其餘照常：有 id 的那檔 flags 可能不完整；沒有 id 的，該市場任何一檔都可能少標。',
              }
            : {}),
          ...(batch.fallbacks.length > 0
            ? { fallbackSources: batch.fallbacks.map(fallbackView) }
            : {}),
        })
      }),
  )

  server.registerTool(
    'get_candles',
    {
      title: 'K 線與技術指標',
      description: `一檔商品的 K 線（1、5、15、30、60 分，日、週、月），可附上技術指標：均線 ma5–ma240、布林、KD、MACD、RSI、ATR、OBV、乖離率、均量。指標用來源提供的全部 K 棒計算後才截取最後 limit 根。上市櫃股票與 ETF 預設還原除權息、減資與分割，較早的價格因此和當時的成交價不同；要當時的成交價傳 adjusted: false。${ID_HELP}`,
      inputSchema: {
        id: z.string().describe('商品 id 或台股代號'),
        period: z
          .enum(PERIODS)
          .default('d')
          .describe('1m、5m、15m、30m、60m、d（日）、w（週）、m（月）'),
        limit: z.number().int().min(1).max(300).default(60).describe('回傳最後幾根'),
        indicators: z.array(z.enum(INDICATORS)).default([]),
        adjusted: z
          .boolean()
          .default(true)
          .describe('還原除權息、減資與分割（還原日、還原週、還原月）；false 是當時的成交價'),
      },
      annotations: READ_ONLY,
    },
    ({ id: input, period, limit, indicators, adjusted }) =>
      run(async () => {
        const found = await resolveIds([input], data)
        const id = found.ids[0]
        if (!id) return notFound(found)
        const at = now()
        const [traded, holidays, sources] = await Promise.all([
          data.candles(id, period),
          holidaysFor(data, venueOf(id), at),
          // The candles are worth having without it, as long as that is told.
          adjusted
            ? data.scaleSources(id, period === 'w' || period === 'm').catch(() => null)
            : null,
        ])
        if (traded.length === 0) return fail(`來源沒有 ${id} 的 ${period} K 線。`)
        const bars = sources ? adjustedCandles(id, period, traded, sources) : traded
        const view = candlesView(id, period, bars, indicators, limit, at, holidays)
        const scale =
          listingVenueOf(id) === null
            ? {}
            : {
                adjusted: sources !== null,
                priceNote: sources
                  ? PRICE_NOTES.adjusted
                  : adjusted
                    ? PRICE_NOTES.failed
                    : PRICE_NOTES.traded,
              }
        const { bars: rows, ...head } = view
        return ok({ ...head, ...scale, bars: rows })
      }),
  )

  server.registerTool(
    'get_ranking',
    {
      title: '台股排行',
      description:
        '上市、上櫃或兩者合併的股票排行：漲幅 gainers、跌幅 losers、成交量 volume、成交值 turnover、振幅 amplitude，以及外資 foreign、投信 trust、自營商 dealer 買超（法人是前一交易日盤後資料）。預設前 30 名，用 offset 往下翻；Yahoo 排行的總名次在 total（上市、上櫃各 100 名，上市櫃合併可達數百名，盤中會變）。資料來自 Yahoo 股市。',
      inputSchema: {
        kind: z.enum(RANKINGS),
        market: z
          .enum(['tse', 'otc', 'all'])
          .default('tse')
          .describe('tse 上市、otc 上櫃、all 上市櫃合併'),
        limit: z.number().int().min(1).max(100).default(30).describe('回傳幾名'),
        offset: z
          .number()
          .int()
          .min(0)
          .default(0)
          .describe('跳過前面幾名；0 從第一名開始。翻頁時傳上次的 next'),
      },
      annotations: READ_ONLY,
    },
    ({ kind, market, limit, offset }) =>
      run(async () =>
        ok(rankingView(kind, market, await data.ranking(kind, market, { offset, count: limit }))),
      ),
  )

  /** `get_sector_constituents` for CMoney: list the groups, or one group's members live. */
  const cmoneyMembers = async (name: string | undefined, limit: number) => {
    const dated = await data.cmoneyGroups()
    if (!name || normalizeQuery(name) === '') return ok(cmoneyListView(dated))
    const wanted = normalizeQuery(name)
    // No name is in two families today (2026-12-14), but nothing says it cannot be: concepts first.
    const matches = CMONEY_FAMILIES.flatMap((family) =>
      dated.groups.filter((g) => g.kind === family && normalizeQuery(g.name) === wanted),
    )
    const group = matches[0]
    if (!group) {
      const near = dated.groups
        .filter((g) => {
          const n = normalizeQuery(g.name)
          return n.includes(wanted) || wanted.includes(n)
        })
        .map((g) => g.name)
      return fail(
        `找不到 CMoney 族群「${name}」。${near.length > 0 ? `相近的名稱：${near.slice(0, 10).join('、')}。` : ''}不帶 name 可以列出所有名稱。`,
      )
    }
    const [entries, gaps] = await Promise.all([data.directory(), data.directoryGaps()])
    const { ids, unknown } = cmoneyMemberIds(group.codes, entries)
    const at = now()
    const [holidays, batch] = await Promise.all([holidaysFor(data, 'tse', at), data.quotes(ids)])
    const live = ids.flatMap((id) => {
      const quote = batch.quotes[id]
      return quote ? [quote] : []
    })
    const previous = await previousSession(live, at, holidays, data)
    const quotes = previous?.quotes ?? live
    if (ids.length > 0 && quotes.length === 0) {
      const reasons = batch.failed.map((f) => `${f.source}: ${f.reason}`).join('；')
      return fail(`取不到「${group.name}」成分的報價${reasons ? `（${reasons}）` : ''}。`)
    }
    const noQuote = ids.filter((id) => !batch.quotes[id])
    const others = matches.slice(1).map((g) => CMONEY_FAMILY_NAMES[g.kind])
    const notes = [
      others.length > 0
        ? `CMoney 的${others.join('、')}也有同名的組，這裡是${CMONEY_FAMILY_NAMES[group.kind]}。`
        : '',
      gaps.length > 0
        ? `證券清單這次缺少${gaps.map((g) => (g === 'twse' ? '上市' : '上櫃')).join('與')}的部分，unlistedCodes 可能只是對不到市場，不代表下市或興櫃。`
        : '',
      noQuote.length > 0
        ? 'membersWithoutQuote 是對得到市場、但這次沒取到報價的成分，不列入 breadth。'
        : '',
    ].filter(Boolean)
    return ok({
      ...groupMembersView(
        { kind: 'cmoney', name: group.name, group, date: dated.date, unknownCodes: unknown },
        quotes,
        limit,
        at,
        holidays,
        notes.length > 0 ? notes.join('') : undefined,
        previous,
      ),
      ...(noQuote.length > 0 ? { membersWithoutQuote: noQuote } : {}),
      ...(batch.failed.length > 0 ? { failedSources: batch.failed } : {}),
      ...(batch.fallbacks.length > 0 ? { fallbackSources: batch.fallbacks.map(fallbackView) } : {}),
    })
  }

  server.registerTool(
    'get_sector_constituents',
    {
      title: '類股、概念股、集團股成分',
      description: `一個類股（上市或上櫃的產業類股，${SECTORS.length} 個）、概念股（如 AI人工智慧、低軌衛星，${STOCK_GROUP_NAMES.concept.length} 組）、集團股（如 台積電、鴻海，${STOCK_GROUP_NAMES.conglomerate.length} 組）或電子產業細分（如 PCB、被動元件，${STOCK_GROUP_NAMES.electronics.length} 組）的成分股報價，依最近一個交易日（盤中就是今天，開盤前是前一個交易日，見 tradingDate）的漲跌幅排序，附整組的漲跌家數、漲跌停家數、平均與中位數漲跌幅與報價時間。不帶 name 時列出這一類的所有名稱（概念股另附 Yahoo 當天最強的 5 個概念）。帶 id 改為反查一檔股票所屬的概念股（最多 5 個）。資料來自 Yahoo 股市；概念股、集團股、電子產業細分是 Yahoo 的分類，含上市與上櫃、不含興櫃（market 只用於類股）。kind: cmoney 用 CMoney 股市爆料同學會的族群（有 ABF載板、CoWoS、重電這種更細的題材與細產業），成分來自 CMoney、報價來自 Yahoo，另附 CMoney 的族群指數漲跌。`,
      inputSchema: {
        kind: z
          .enum(['sector', 'concept', 'conglomerate', 'electronics', 'cmoney'])
          .default('sector')
          .describe(
            'sector 類股、concept 概念股、conglomerate 集團股、electronics 電子產業細分（以上是 Yahoo 的分類）；cmoney 是 CMoney 的族群（概念、細產業、集團）',
          ),
        name: z
          .string()
          .min(1)
          .max(40)
          .optional()
          .describe('名稱，例如 半導體、AI人工智慧、台積電、PCB；省略時列出所有名稱'),
        market: z
          .enum(['tse', 'otc'])
          .optional()
          .describe('只用於 sector：tse 上市、otc 上櫃；同名類股兩個市場都有時預設上市'),
        limit: z.number().int().min(1).max(300).default(50).describe('最多列出幾檔成分'),
        id: z
          .string()
          .optional()
          .describe(
            '反查：一檔上市、上櫃股票所屬的概念股（Yahoo 只回這檔所屬概念中當天最強的最多 5 個）；帶 id 時不能帶 name，kind 只能是 concept 或省略',
          ),
      },
      annotations: READ_ONLY,
    },
    ({ kind, name, market, limit, id: input }) =>
      run(async () => {
        if (input !== undefined) {
          if (name !== undefined)
            return fail('id 與 name 只能帶一個：id 反查所屬概念，name 列一組的成分。')
          if (kind !== 'sector' && kind !== 'concept') {
            if (kind === 'cmoney') return fail('反查只支援 Yahoo 的概念股（kind: concept）。')
            return fail(
              `反查只支援概念股（kind: concept）；Yahoo 沒有提供${GROUP_KIND_NAMES[kind]}的反查。`,
            )
          }
          const id = await listedSecurity(input, data, '所屬概念')
          if (typeof id !== 'string') return id
          return ok(conceptsOfView(id, await data.conceptsOf(id), now()))
        }
        if (kind === 'cmoney') return cmoneyMembers(name, limit)
        // Whitespace only is no name: it would "contain" every name.
        if (!name || normalizeQuery(name) === '') {
          if (kind === 'sector') {
            const sectors = SECTORS.filter((s) => !market || s.market === market)
            return ok(groupListView(kind, sectors, null))
          }
          const top =
            kind === 'concept'
              ? await data.topConcepts().catch((error: unknown) => describeError(error))
              : null
          return ok(
            groupListView(
              kind,
              STOCK_GROUP_NAMES[kind].map((n) => ({ name: n })),
              top,
            ),
          )
        }
        const wanted = normalizeQuery(name)
        const at = now()
        const holidays = await holidaysFor(data, 'tse', at)
        if (kind === 'sector') {
          const matches = SECTORS.filter((s) => normalizeQuery(s.name) === wanted)
          const sector = matches.find((s) => !market || s.market === market)
          if (!sector && matches.length > 0) {
            const has = matches[0]!.market === 'tse' ? '上市' : '上櫃'
            const asked = market === 'tse' ? '上市' : '上櫃'
            return fail(
              `${asked}沒有「${matches[0]!.name}」類股，${has}有：改帶 market: ${matches[0]!.market}。`,
            )
          }
          if (!sector) return fail(unknownGroup(kind, name))
          const other = !market && matches.some((s) => s.market !== sector.market)
          const quotes = await data.sectorConstituents(sector)
          const previous = await previousSession(quotes, at, holidays, data)
          return ok(
            groupMembersView(
              { kind, name: sector.name, market: sector.market },
              previous?.quotes ?? quotes,
              limit,
              at,
              holidays,
              other ? '上櫃也有同名類股，要看上櫃的請帶 market: otc。' : undefined,
              previous,
            ),
          )
        }
        const groupName = STOCK_GROUP_NAMES[kind].find((n) => normalizeQuery(n) === wanted)
        if (!groupName) return fail(unknownGroup(kind, name))
        const quotes = await data.groupConstituents({ kind, name: groupName })
        const previous = await previousSession(quotes, at, holidays, data)
        return ok(
          groupMembersView(
            { kind, name: groupName },
            previous?.quotes ?? quotes,
            limit,
            at,
            holidays,
            undefined,
            previous,
          ),
        )
      }),
  )

  server.registerTool(
    'get_group_ranking',
    {
      title: '族群強弱排行',
      description: `所有族群的漲跌排行，看資金輪動到哪些題材。source: yahoo 是 Yahoo 的 ${STOCK_GROUP_NAMES.concept.length} 組概念股，盤中即時，附當日與近 20 個交易日的漲跌（成分的簡單平均，含興櫃）；一次要約 15 秒。source: cmoney 是 CMoney 股市爆料同學會的族群（kind: concept 概念約 157 組，例如 CoWoS、矽光子、重電；kind: industry 細產業約 87 組，例如 電子上游-ABF），是 CMoney 的族群指數漲跌（日、週、月），盤中是前一交易日的、收盤後才換成當天，附資料所屬的交易日。`,
      inputSchema: {
        source: z
          .enum(['yahoo', 'cmoney'])
          .default('yahoo')
          .describe('yahoo 即時概念股；cmoney 族群指數（盤後）'),
        kind: z
          .enum(['concept', 'industry'])
          .default('concept')
          .describe('只用於 cmoney：concept 概念、industry 細產業'),
        sortBy: z
          .enum(['day', 'week', 'month'])
          .default('day')
          .describe('day 當日；month：yahoo 是近 20 個交易日、cmoney 是月漲跌；week 只有 cmoney'),
        order: z.enum(['desc', 'asc']).default('desc').describe('desc 最強在前、asc 最弱在前'),
        limit: z.number().int().min(1).max(160).default(20).describe('最多列出幾組'),
      },
      annotations: READ_ONLY,
    },
    ({ source, kind, sortBy, order, limit }) =>
      run(async () => {
        if (source === 'yahoo') {
          if (sortBy === 'week')
            return fail('Yahoo 的概念股沒有週漲跌：改用 sortBy: day 或 month，或 source: cmoney。')
          if (kind !== 'concept') return fail('Yahoo 只有概念股的排行；細產業請用 source: cmoney。')
          return ok(yahooRankingView(await data.conceptRanking(), sortBy, order, limit, now()))
        }
        return ok(cmoneyRankingView(await data.cmoneyGroups(), kind, sortBy, order, limit, now()))
      }),
  )

  server.registerTool(
    'get_stock_chips',
    {
      title: '個股籌碼',
      description: `一檔台股（上市、上櫃、ETF）的盤後籌碼：三大法人每日買賣超（張）、連買連賣天數、5 日與 20 日累計、外資持股比例；融資、融券、借券賣出餘額與 5 日、20 日變化、券資比；集保大戶（400 張、1000 張以上）與小額持股的人數與比例（每週）；主力進出：前 15 大買超、賣超分點與 1／5／20 日籌碼集中度。附上資料所屬的交易日，以及今天的資料是否還沒發布。${ID_HELP}`,
      inputSchema: {
        id: z.string().describe('台股 id 或代號'),
        days: z
          .number()
          .int()
          .min(1)
          .max(CHIP_HISTORY_MAX_DAYS)
          .default(20)
          .describe('回傳最近幾個交易日的每日明細'),
      },
      annotations: READ_ONLY,
    },
    ({ id: input, days }) =>
      run(async () => {
        const found = await resolveIds([input], data)
        const id = found.ids[0]
        if (!id) return notFound(found)
        const venue = venueOf(id)
        if ((venue !== 'tse' && venue !== 'otc') || isIndex(id)) {
          return fail(`${id} 沒有籌碼資料：只有上市、上櫃的個股與 ETF 有。`)
        }
        const at = now()
        const [chips, holidays] = await Promise.all([
          data.stockChips(id, days),
          holidaysFor(data, venue, at),
        ])
        return ok(stockChipsView(id, chips, at, holidays))
      }),
  )

  server.registerTool(
    'get_major_holder_history',
    {
      title: '千張大戶歷史',
      description: `一檔台股每週的千張大戶（持股超過 1,000 張）人數與持股比例，以及外資、董監持股比例；一次兩年，可往前翻到 2019 年底。ETF 沒有千張大戶。完整的 15 級分布用 get_shareholder_distribution_history。${ID_HELP}`,
      inputSchema: {
        id: z.string().describe('台股 id 或代號'),
        to: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional()
          .describe(
            'YYYY-MM-DD，回傳在這天以前開始的週（最新一週可能結束在這天之後幾天）；省略時是今天。翻頁時傳上次的 next',
          ),
      },
      annotations: READ_ONLY,
    },
    ({ id: input, to }) =>
      run(async () => {
        const id = await listedSecurity(input, data)
        if (typeof id !== 'string') return id
        return ok(majorHolderView(id, await data.majorHolders(id, to)))
      }),
  )

  server.registerTool(
    'get_fundamentals',
    {
      title: '基本面歷史',
      description: `一檔台股（上市、上櫃個股與 ETF）的公司歷史：月營收（最多 60 個月，含月增、年增、累計）、單季 EPS 與營收（最多 20 季）、股利（每次配息配股與依發放年度的彙總，最早到 1990 年代，含殖利率與填息天數）、公司行事曆（除權息、法說會、股東會、停券）、本益比河流（近 12 個月的均價、近四季 EPS 與 6 條本益比倍數的價格）、公司基本資料（company：董事長、總經理、主要業務、成立與上市日、資本額、已發行股數，可算市值與週轉率）；ETF 另有資料卡（etf：標的指數、規模、經理費、含息報酬與淨值報酬、折溢價、資產配置、產業權重、前十大持股），個股另有持有它的 ETF（etfHolders：各 ETF 的持股比重）。ETF 只有股利、行事曆、河流的價格與資料卡。資料來自 Yahoo 股市，美股沒有。${ID_HELP}`,
      inputSchema: {
        id: z.string().describe('台股 id 或代號'),
        parts: z
          .array(z.enum(FUNDAMENTAL_PARTS))
          .min(1)
          .optional()
          .describe(
            '要哪些部分：revenue 月營收、earnings 單季 EPS、dividends 股利、calendar 行事曆、peRiver 本益比河流、company 公司基本資料、etf ETF 資料卡（只有 ETF）、etfHolders 持有這檔的 ETF（只有個股）；省略時全部',
          ),
        months: z.number().int().min(1).max(60).default(13).describe('月營收回傳幾個月'),
        quarters: z.number().int().min(1).max(20).default(8).describe('單季資料回傳幾季'),
        payouts: z
          .number()
          .int()
          .min(1)
          .max(80)
          .default(12)
          .describe('股利回傳幾筆（每次發放與年度彙總各自計算）'),
      },
      annotations: READ_ONLY,
    },
    ({ id: input, parts, months, quarters, payouts }) =>
      run(async () => {
        const id = await listedSecurity(input, data, '基本面資料')
        if (typeof id !== 'string') return id
        const wanted = [...new Set(parts ?? FUNDAMENTAL_PARTS)].toSorted()
        const result = await data.fundamentals(id, wanted)
        const asOf = dateInZone(now().getTime(), MARKETS.tse.timeZone)
        return ok(fundamentalsView(id, result, { months, quarters, payouts }, asOf))
      }),
  )

  server.registerTool(
    'get_volume_profile',
    {
      title: '分價量表',
      description: `一檔台股（上市、上櫃個股與 ETF）在各價位的成交量（張）：今天每個成交過的價位（盤中即時），以及近一季分成 10 個價格區間的量與 Yahoo 算的支撐、壓力價。附最大量的價位，以及量在目前成交價之上、之下各佔多少。來源沒有內外盤拆分。資料來自 Yahoo 股市，指數、期貨與美股沒有。${ID_HELP}`,
      inputSchema: {
        id: z.string().describe('台股 id 或代號'),
      },
      annotations: READ_ONLY,
    },
    ({ id: input }) =>
      run(async () => {
        const id = await listedSecurity(input, data, '分價資料')
        if (typeof id !== 'string') return id
        const at = now()
        const [profiles, batch, holidays] = await Promise.all([
          data.volumeProfiles(id),
          // The price only places the volume around it; the profile stands without it.
          data.quotes([id]).catch(() => EMPTY_BATCH),
          holidaysFor(data, venueOf(id), at),
        ])
        if (!profiles.day.ok && !profiles.quarter.ok) {
          return fail(
            `資料來源失敗：當日 ${profiles.day.reason}；近一季 ${profiles.quarter.reason}`,
          )
        }
        return ok(volumeProfileView(id, profiles, batch.quotes[id], at, holidays))
      }),
  )

  server.registerTool(
    'get_time_and_sales',
    {
      title: '成交明細',
      description: `一檔台股（上市、上櫃個股與 ETF）今天的成交明細，由新到舊。每一列是 5 秒內成交的彙總（一個代表價與總量），不是逐筆，也沒有買賣方向；大型股一天約 3,000 列。附這次回傳範圍的總量、各列價格的高低與最大量的一列。每 30 列一個請求。資料來自 Yahoo 股市。${ID_HELP}`,
      inputSchema: {
        id: z.string().describe('台股 id 或代號'),
        count: z.number().int().min(1).max(300).default(60).describe('回傳幾列'),
        offset: z
          .number()
          .int()
          .min(0)
          .default(0)
          .describe('從最新往回跳過幾列；0 是最新。翻頁時傳上次的 next'),
      },
      annotations: READ_ONLY,
    },
    ({ id: input, count, offset }) =>
      run(async () => {
        const id = await listedSecurity(input, data, '成交明細')
        if (typeof id !== 'string') return id
        const result = await data.tradeSnapshots(id, count, offset)
        return ok(tradeSnapshotsView(id, result, offset, now()))
      }),
  )

  server.registerTool(
    'get_shareholder_distribution_history',
    {
      title: '集保股權分散表歷史',
      description: `一檔台股（含 ETF）每週完整的集保戶股權分散表：15 個持股級距的人數、股數與比例。集保一次只給一週，每週約 3 秒，所以每次最多 13 週；集保約保存三年。每次最多 15 個請求（約 45 秒），用完就提早回傳 next；翻到起點的那一頁要多確認，所以週數可能比 count 少。只看千張大戶趨勢時，get_major_holder_history 快得多。${ID_HELP}`,
      inputSchema: {
        id: z.string().describe('台股 id 或代號'),
        count: z.number().int().min(1).max(13).default(4).describe('週數'),
        latest: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional()
          .describe('YYYY-MM-DD，從包含這天的那週往前；省略時從最新一週。翻頁時傳上次的 next'),
      },
      annotations: READ_ONLY,
    },
    ({ id: input, count, latest }) =>
      run(async () => {
        const id = await listedSecurity(input, data)
        if (typeof id !== 'string') return id
        return ok(distributionHistoryView(id, await data.distributionHistory(id, latest, count)))
      }),
  )

  server.registerTool(
    'get_derivatives_positioning',
    {
      title: '期貨與選擇權法人',
      description:
        '三大法人在台指期（大台、小台或微台）的未平倉：淨多空口數、1／5／20 日增減、連續增減天數、在過去一年的分位數，以及每日明細；另附臺指選擇權（TXO）法人的買權、賣權未平倉與偏多偏空金額。資料來自期交所盤後下載，附資料所屬的交易日。',
      inputSchema: {
        contract: z
          .enum(['TXF', 'MXF', 'TMF'])
          .default('TXF')
          .describe('TXF 大台、MXF 小台、TMF 微台'),
        days: z.number().int().min(1).max(60).default(10).describe('回傳最近幾個交易日的每日明細'),
      },
      annotations: READ_ONLY,
    },
    ({ contract, days }) =>
      run(async () => ok(derivativesView(contract, await data.derivatives(contract, days)))),
  )

  server.registerTool(
    'get_institutional_totals',
    {
      title: '大盤法人買賣金額歷史',
      description:
        '上市或上櫃全市場的三大法人買賣超金額（億元），可選日、週、月，由新到舊，最多 20 期一頁，附合計與往前翻頁用的 next。上市從 2004 年、上櫃從 2018 年起都查得到。交易所一次只給一期，而且有限速：每期約 2.5 秒，日資料 20 期第一次約 50 秒；看幾個月以上的趨勢請用週（w）或月（m），期數少、快很多。',
      inputSchema: {
        market: z.enum(['tse', 'otc']).default('tse').describe('tse 上市、otc 上櫃'),
        period: z.enum(['d', 'w', 'm']).default('d').describe('d 日、w 週、m 月'),
        count: z.number().int().min(1).max(20).default(10).describe('期數'),
        latest: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional()
          .describe('YYYY-MM-DD，從包含這天的那一期往前；省略時從今天。翻頁時傳上次的 next'),
      },
      annotations: READ_ONLY,
    },
    ({ market, period, count, latest }) =>
      run(async () => {
        const listing = market === 'tse' ? 'twse' : 'tpex'
        const page = await data.institutionalHistory(listing, period, latest, count)
        return ok(institutionalHistoryView(listing, period, page))
      }),
  )

  server.registerTool(
    'get_put_call_history',
    {
      title: '選擇權 Put/Call 比歷史',
      description:
        '臺指選擇權每日的 Put/Call 比（未平倉與成交量），由舊到新；可往前翻頁，資料從 2001 年底起。',
      inputSchema: {
        days: z.number().int().min(1).max(365).default(30).describe('往前幾個日曆日'),
        to: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional()
          .describe('YYYY-MM-DD，最後一天；省略時是今天。翻頁時傳上次的 next'),
      },
      annotations: READ_ONLY,
    },
    ({ days, to }) => run(async () => ok(putCallHistoryView(await data.putCallHistory(to, days)))),
  )

  server.registerTool(
    'get_options_open_interest',
    {
      title: '選擇權未平倉結構',
      description:
        '臺指選擇權（TXO）各到期日（週選、月選）的未平倉結構：買權與賣權未平倉、Put/Call 比、最大痛點（max pain）、未平倉最多的履約價（壓力與支撐）。預設是期交所最新一個交易日，也可指定日期。',
      inputSchema: {
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional()
          .describe('YYYY-MM-DD；省略時取最新一個交易日'),
      },
      annotations: READ_ONLY,
    },
    ({ date }) =>
      run(async () => {
        const structure = await data.optionsStructure(date)
        if (!structure) return fail(`期交所沒有 ${date ?? '最近一週'} 的臺指選擇權資料。`)
        return ok(optionsStructureView(structure))
      }),
  )

  server.registerTool(
    'get_market_overview',
    {
      title: '大盤總覽',
      description:
        '一次看整體市場：加權、櫃買指數的即時點位、成交值與漲跌家數；上市櫃創 20、60、240 日新高與 240 日新低的家數；上市櫃前一交易日收盤站上、跌破 5、20、60 日均線的家數；台指期近月的價格、未平倉與基差；費半、那斯達克、標普 500、VIX；以及最近一個交易日的盤後籌碼：上市與上櫃的三大法人買賣超金額、三大法人台指期未平倉、選擇權 Put/Call 比。盤後資料都附上它所屬的交易日。',
      inputSchema: {},
      annotations: READ_ONLY,
    },
    () =>
      run(async () => {
        const at = now()
        const calendars = new Map<Venue, HolidayCalendar>()
        for (const venue of VENUES) calendars.set(venue, await holidaysFor(data, venue, at))
        // `holidays` answers an empty calendar when TWSE fails, and every year has closures: then
        // the counts go undated rather than dated on weekdays alone. Last year's covers January.
        const thisYear = calendars.get('tse') ?? new Set<string>()
        const year = Number(dateInZone(at.getTime(), MARKETS.tse.timeZone).slice(0, 4))
        const lastYear = await data.holidays('tse', year - 1)
        const overview = await data.overview(
          thisYear.size > 0 ? new Set([...lastYear, ...thisYear]) : undefined,
        )
        return ok(overviewView(overview, at, calendars))
      }),
  )

  server.registerTool(
    'get_market_status',
    {
      title: '市場狀態',
      description:
        '台股上市、上櫃、台指期、美股現在是否在交易（盤中、日盤、夜盤、未開盤、收盤、休市），附各市場的當地時間與交易時段。美股另有延長時段（盤前、盤後、夜間，標 extendedHours）：價格會動，但 trading 只代表正規時段，漲跌以正規收盤為準。休市日：台灣依證交所行事曆，美股依 NYSE 規則。',
      inputSchema: {},
      annotations: READ_ONLY,
    },
    () =>
      run(async () => {
        const at = now()
        const markets = []
        for (const venue of VENUES) {
          markets.push(marketStatusView(venue, at, await holidaysFor(data, venue, at)))
        }
        return ok({ markets })
      }),
  )
}
