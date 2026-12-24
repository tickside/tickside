import { amplitude, basis, limitState } from '@tickside/core/compute/quote-metrics'
import type { HolderConcentration, MarginSummary } from '@tickside/core/compute/chips'
import {
  atr,
  bias,
  bollinger,
  kd,
  macd,
  obv,
  rsi,
  sma,
  type Series,
} from '@tickside/core/compute/indicators'
import {
  intradayBarLabel,
  periodKey,
  type Candle,
  type CandlePeriod,
} from '@tickside/core/domain/candle'
import type {
  FuturesPosition,
  InstitutionalFlows,
  InstitutionalTotals,
} from '@tickside/core/domain/chips'
import type { DirectoryEntry } from '@tickside/core/domain/directory'
import {
  isIndex,
  TAIEX,
  TPEX_INDEX,
  TX_NEAR,
  venueOf,
  type InstrumentId,
  type Venue,
} from '@tickside/core/domain/instrument'
import {
  latestSessionDate,
  marketDate,
  marketOf,
  marketPhase,
  MARKETS,
  zonedClock,
  type HolidayCalendar,
} from '@tickside/core/domain/market'
import type { ListingVenue } from '@tickside/core/domain/market-day'
import {
  isTaiwanTradingDate,
  nextTaiwanTradingDate,
  publicationStatus,
} from '@tickside/core/domain/publication'
import { change, changeRatio, type PriceLevel, type Quote } from '@tickside/core/domain/quote'
import type { Ranking, RankingKind, RankingMarket } from '@tickside/core/domain/ranking'
import {
  OVERVIEW_GLOBAL,
  type MaBreadth,
  type MarketOverview,
} from '@tickside/core/services/market-overview'
import type {
  DerivativesPositioning,
  OptionsStructure,
  PutCallHistory,
} from '@tickside/core/services/derivatives'
import type { DistributionHistoryPage, MajorHolderPage } from '@tickside/core/services/shareholders'
import {
  institutionalHistoryStart,
  type InstitutionalHistoryPage,
  type InstitutionalReport,
  type ListingMarket,
} from '@tickside/core/services/institutional-totals'
import type { ReportPeriod } from '@tickside/core/domain/report-periods'
import type { BrokerChips, StockChips } from '@tickside/core/services/stock-chips'
import type { Fundamentals } from '@tickside/core/services/fundamentals'
import type { CompanyEvent, CompanyProfile } from '@tickside/core/domain/fundamentals'
import type { EtfProfile } from '@tickside/core/domain/etf'
import type { FuturesGroupSummary, OptionsGroupBias } from '@tickside/core/compute/derivatives'
import type { TradingFlags } from '@tickside/core/compute/trading-flags'
import { summarizeVolumeProfile } from '@tickside/core/compute/trade-detail'
import type { VolumeBin, VolumeProfile } from '@tickside/core/domain/trade-detail'
import type { TradeSnapshotRun, VolumeProfiles } from '@tickside/core/services/trade-detail'
import { groupBreadth } from '@tickside/core/compute/group-breadth'
import type { ConceptsOf, GroupChange } from '@tickside/core/data/sources/yahoo/sectors'
import type { CmoneyGroup, CmoneyGroupKind } from '@tickside/core/data/sources/cmoney/groups'
import type { ConceptRanking } from '@tickside/core/services/concept-ranking'
import type { DatedCmoneyGroups } from '@tickside/core/services/cmoney-groups'

import { dateInZone, isoInZone } from './time'

/**
 * Turns core's records into what an LLM reads: every number carries its unit in its name or a
 * sibling field, percentages are percent (not ratios), times are in the market's own zone with
 * the offset, and the market's state is spelled out (ADR 0012).
 */

/** Rounds away float noise such as 93.25 − 96.4 = −3.1500000000000057. */
export const round = (value: number | null, digits = 4): number | null =>
  value === null || !Number.isFinite(value) ? null : Number(value.toFixed(digits))

export const percent = (ratio: number | null): number | null =>
  round(ratio === null ? null : ratio * 100, 2)

const INDEX_VOLUME = '來源自己的單位，不可與個股的量比較'
/** Yahoo's TAIEX / TPEx candles carry turnover in millions of NT$ (data-sources §2.1). */
const TW_INDEX_CANDLE_VOLUME = '百萬元（成交值，不是成交量）'

function volumeUnitOf(id: InstrumentId): string {
  return isIndex(id) ? INDEX_VOLUME : marketOf(id).volumeUnit
}

function candleVolumeUnitOf(id: InstrumentId): string {
  const venue = venueOf(id)
  return isIndex(id) && (venue === 'tse' || venue === 'otc')
    ? TW_INDEX_CANDLE_VOLUME
    : volumeUnitOf(id)
}

export function instrumentView(entry: DirectoryEntry) {
  return { id: entry.id, code: entry.code, name: entry.name, market: marketOf(entry.id).label }
}

function levelView(level: PriceLevel) {
  return { price: level.price === 'market' ? '市價' : level.price, size: level.size }
}

/** 注意、處置 as the tool shows them; `{}` when the security has neither. */
export function flagsView(flags: TradingFlags | undefined) {
  if (!flags) return {}
  const { attention, disposition, warning } = flags
  return {
    flags: {
      ...(warning
        ? {
            attentionWarning: {
              listed: warning.listed,
              situation: warning.situation,
              meaning: `截至 ${warning.listed} 的注意次數已接近處置標準：下一個交易日若再被公布注意，就會被處置（交易所的預告，實際以公告為準）。`,
            },
          }
        : {}),
      ...(attention.length > 0
        ? { attention: attention.map(({ announced, reason }) => ({ announced, reason })) }
        : {}),
      ...(disposition
        ? {
            disposition: {
              status: disposition.state === 'active' ? '處置中' : '已公告、尚未開始',
              from: disposition.from,
              to: disposition.to,
              measure: disposition.measure,
              reason: disposition.reason,
              matchEveryMinutes: disposition.matchEveryMinutes,
            },
          }
        : {}),
    },
  }
}

/** The trading day a quote's last trade counts toward: a futures night's is the next day that trades. */
function tradingDateOf(quote: Quote, holidays: HolidayCalendar | undefined): string {
  const venue = venueOf(quote.id)
  const date = marketDate(venue, new Date(quote.time))
  // `marketDate` skips weekends only: the night on a holiday's eve would be dated on the holiday.
  return venue === 'fut' && !isTaiwanTradingDate(date, holidays)
    ? nextTaiwanTradingDate(date, holidays)
    : date
}

/** Said beside quotes asked for before Taiwan's open, when Yahoo is part way through its reset. */
export const PRE_OPEN_NOTE =
  '台股還沒開盤，來源逐檔清掉前一個交易日的價格，所以同一刻的台股報價有兩種。price 有值的，price、change 是 priceDate 那天的收盤與漲跌，prevClose 是再前一個交易日的收盤；price 是 null 的，已經換到今天，prevClose 是最近一個交易日的收盤（今天漲跌的基準），還沒有今天的漲跌。有 price 但 priceDate 是 null 的，是備援來源的報價，無法判斷是哪一天的。除權息日的 prevClose 是參考價。'

/**
 * `fromFallback`: the quote is MIS's, whose time is its snapshot's and not the last trade's, so
 * before the open it does not say which day the price is of.
 */
export function quoteView(
  quote: Quote,
  now: Date,
  holidays: HolidayCalendar | undefined,
  fromFallback = false,
) {
  const market = marketOf(quote.id)
  const phase = marketPhase(market, now, holidays)
  return {
    id: quote.id,
    name: quote.name,
    market: market.label,
    currency: market.currency,
    marketStatus: phase.label,
    trading: phase.trading,
    price: quote.price,
    priceDate:
      quote.price === null || quote.time <= 0 || (fromFallback && phase.label === '未開盤')
        ? null
        : tradingDateOf(quote, holidays),
    change: round(change(quote)),
    changePercent: percent(changeRatio(quote)),
    prevClose: quote.prevClose,
    open: quote.open,
    high: quote.high,
    low: quote.low,
    amplitudePercent: percent(amplitude(quote)),
    volume: quote.volume,
    volumeUnit: volumeUnitOf(quote.id),
    limitUp: quote.limitUp,
    limitDown: quote.limitDown,
    /** `limit-up` / `limit-down` when the last trade is at a daily limit. */
    limitState: limitState(quote),
    ...(quote.bids.length > 0 || quote.asks.length > 0
      ? {
          orderBook: {
            sizeUnit: volumeUnitOf(quote.id),
            bids: quote.bids.map(levelView),
            asks: quote.asks.map(levelView),
          },
        }
      : {}),
    quoteTime: quote.time > 0 ? isoInZone(quote.time, market.timeZone) : null,
    ...extendedView(quote),
  }
}

/**
 * A US quote's last pre-market, post-market or overnight trade, beside the regular figures (which
 * stay the latest regular session's). Change is against the quote's own price, that close.
 */
function extendedView(quote: Quote) {
  const x = quote.extended
  if (!x) return {}
  return {
    extendedHours: {
      session: x.session,
      price: x.price,
      change: round(x.change),
      changePercent: quote.price ? percent(x.change / quote.price) : null,
      time: isoInZone(x.time, marketOf(quote.id).timeZone),
    },
  }
}

export const MA_PERIODS = [5, 10, 20, 60, 120, 240] as const
export const INDICATORS = [
  ...MA_PERIODS.map((period) => `ma${period}` as const),
  'bollinger',
  'kd',
  'macd',
  'rsi',
  'atr',
  'obv',
  'bias',
  'volume_ma',
] as const
export type IndicatorName = (typeof INDICATORS)[number]

/** Same parameters as the extension's chart (apps/extension/src/features/instrument-detail/indicators.ts). */
export const INDICATOR_PARAMS: Record<IndicatorName, string> = {
  ma5: 'SMA 5',
  ma10: 'SMA 10',
  ma20: 'SMA 20',
  ma60: 'SMA 60',
  ma120: 'SMA 120',
  ma240: 'SMA 240',
  bollinger: 'SMA 20 ± 2 母體標準差（bbUpper / bbMid / bbLower）',
  kd: 'KD 9（台灣算法：K = ⅔K′ + ⅓RSV，D = ⅔D′ + ⅓K，起始 50）',
  macd: 'MACD 12 / 26 / 9（dif、macd 為訊號線、osc = dif − macd）',
  rsi: 'RSI 6 與 12（rsi6、rsi12）',
  atr: 'ATR 14，Wilder 平滑（atr14，單位同價格）',
  obv: 'OBV：上漲日加量、下跌日減量的累計（obv，單位同 volumeUnit；從第一根 K 棒起算，只看變化不看絕對值）',
  bias: '乖離率 20 與 60（bias20Percent、bias60Percent：收盤相對均線的百分比）',
  volume_ma: '量的 5 日與 20 日均量（volMa5、volMa20，單位同 volumeUnit）',
}

const asPercent = (values: Series) => values.map((v) => (v === null ? null : v * 100))

const DAILY_OR_LONGER: ReadonlySet<CandlePeriod> = new Set(['d', 'w', 'm'])

const INTRADAY_SECONDS: Record<Exclude<CandlePeriod, 'd' | 'w' | 'm'>, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '60m': 3600,
}

/**
 * Whether the last bar is still forming. An intraday bar is unfinished while its close is after
 * `now`: Yahoo labels Taiwan bars by their close and US bars by their start (`intradayBarLabel`,
 * data-sources §2.1). A daily or longer bar is unfinished while the market trades in the period
 * it covers.
 */
function lastBarInProgress(
  id: InstrumentId,
  period: CandlePeriod,
  last: Candle,
  now: Date,
  trading: boolean,
  timeZone: string,
): boolean {
  if (period !== 'd' && period !== 'w' && period !== 'm') {
    const length = INTRADAY_SECONDS[period] ?? 0
    const close = intradayBarLabel(venueOf(id)) === 'end' ? last.time : last.time + length
    return close * 1000 > now.getTime()
  }
  if (!trading) return false
  const barDate = dateInZone(last.time * 1000, timeZone)
  const today = dateInZone(now.getTime(), timeZone)
  // A futures night session already builds the next trading day's bar (Yahoo dates 12/07 15:00's
  // trading 12/08), so a bar dated after today is forming too.
  if (period === 'd') return barDate >= today
  // Weekly bars carry the week's start (US) or its latest trading day (Taiwan): compare weeks.
  return periodKey(barDate, period) >= periodKey(today, period)
}

/**
 * Bars with the requested indicators. Indicators are computed over every bar the source returns
 * and only then cut to the last `limit`, so the first returned values are already warmed up.
 */
export function candlesView(
  id: InstrumentId,
  period: CandlePeriod,
  bars: readonly Candle[],
  indicators: readonly IndicatorName[],
  limit: number,
  now: Date,
  holidays: HolidayCalendar | undefined,
) {
  const market = marketOf(id)
  const last = bars.at(-1)
  const trading = marketPhase(market, now, holidays).trading
  const closes = bars.map((bar) => bar.close)
  const volumes = bars.map((bar) => bar.volume)
  const series: Record<string, Series> = {}
  for (const name of new Set(indicators)) {
    if (name.startsWith('ma')) series[name] = sma(closes, Number(name.slice(2)))
    if (name === 'bollinger') {
      const { mid, upper, lower } = bollinger(closes, 20, 2)
      Object.assign(series, { bbUpper: upper, bbMid: mid, bbLower: lower })
    }
    if (name === 'kd') {
      const { k, d } = kd(
        bars.map((bar) => bar.high),
        bars.map((bar) => bar.low),
        closes,
        9,
      )
      Object.assign(series, { k, d })
    }
    if (name === 'macd') {
      const result = macd(closes, 12, 26, 9)
      Object.assign(series, { dif: result.dif, macd: result.macd, osc: result.osc })
    }
    if (name === 'rsi') Object.assign(series, { rsi6: rsi(closes, 6), rsi12: rsi(closes, 12) })
    if (name === 'atr') {
      series.atr14 = atr(
        bars.map((bar) => bar.high),
        bars.map((bar) => bar.low),
        closes,
        14,
      )
    }
    if (name === 'obv') series.obv = obv(closes, volumes)
    if (name === 'bias') {
      series.bias20Percent = asPercent(bias(closes, 20))
      series.bias60Percent = asPercent(bias(closes, 60))
    }
    if (name === 'volume_ma')
      Object.assign(series, { volMa5: sma(volumes, 5), volMa20: sma(volumes, 20) })
  }
  const start = Math.max(0, bars.length - limit)
  const time = (seconds: number) =>
    DAILY_OR_LONGER.has(period)
      ? dateInZone(seconds * 1000, market.timeZone)
      : isoInZone(seconds * 1000, market.timeZone)
  return {
    id,
    period,
    timeZone: market.timeZone,
    currency: market.currency,
    volumeUnit: candleVolumeUnitOf(id),
    barsAvailable: bars.length,
    barsReturned: bars.length - start,
    lastBarInProgress:
      last !== undefined && lastBarInProgress(id, period, last, now, trading, market.timeZone),
    note: DAILY_OR_LONGER.has(period)
      ? '日、週、月 K 只給日期。lastBarInProgress 為 true 時，最後一根是盤中還沒收完的 K 棒，收盤價是目前價。指標不足期數時為 null。'
      : intradayBarLabel(venueOf(id)) === 'end'
        ? '分 K 的 time 是 K 棒的「結束」時間，例如 30 分 K 的 09:30 涵蓋 09:00–09:30。lastBarInProgress 為 true 時，最後一根還沒走完。指標不足期數時為 null。'
        : '美股分 K 的 time 是 K 棒的「開始」時間，例如 30 分 K 的 09:30 涵蓋 09:30–10:00；16:00 那一根是收盤價的標記，量為 0。lastBarInProgress 為 true 時，最後一根還沒走完。指標不足期數時為 null。',
    ...(indicators.length > 0
      ? {
          indicatorParams: Object.fromEntries(
            [...new Set(indicators)].map((n) => [n, INDICATOR_PARAMS[n]]),
          ),
        }
      : {}),
    bars: bars.slice(start).map((bar, offset) => {
      const i = start + offset
      return {
        time: time(bar.time),
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        volume: bar.volume,
        ...Object.fromEntries(
          Object.entries(series).map(([key, values]) => [key, round(values[i] ?? null)]),
        ),
      }
    }),
  }
}

const INSTITUTIONAL: ReadonlySet<RankingKind> = new Set(['foreign', 'trust', 'dealer'])

/** What a ranking entry's limit state means to an LLM; `…-opened` hit the limit and left it. */
function limitStateOf(entry: Ranking['entries'][number]) {
  if (entry.limitUp) return 'limit-up'
  if (entry.limitDown) return 'limit-down'
  if (entry.limitUpOpened) return 'limit-up-opened'
  if (entry.limitDownOpened) return 'limit-down-opened'
  return null
}

export function rankingView(kind: RankingKind, market: RankingMarket, ranking: Ranking) {
  const institutional = INSTITUTIONAL.has(kind)
  return {
    kind,
    market: market === 'all' ? '上市櫃' : MARKETS[market].label,
    asOf: ranking.asOf > 0 ? isoInZone(ranking.asOf, 'Asia/Taipei') : null,
    note: institutional
      ? '法人買賣超是前一交易日盤後的資料；price、changePercent 為前一交易日收盤。netBuy 單位是張。'
      : '盤中即時排行。volume 單位是張，turnover 單位是新台幣元。limitState 的 limit-up-opened 是今天曾漲停、現在已打開（跌停同理）。盤中名次一直在變，分次翻頁時前後兩頁可能重複或漏掉幾檔；rank 是 Yahoo 給的名次。',
    total: ranking.total,
    next: ranking.nextOffset,
    entries: ranking.entries.map((entry) => ({
      rank: entry.rank,
      id: entry.id,
      name: entry.name,
      price: entry.price,
      change: round(entry.change),
      changePercent: percent(entry.changeRatio),
      volume: entry.volume,
      turnover: entry.turnover,
      amplitudePercent: percent(entry.amplitude),
      ...(institutional ? { netBuy: entry.netBuy } : {}),
      limitState: limitStateOf(entry),
    })),
  }
}

export function marketStatusView(venue: Venue, now: Date, holidays: HolidayCalendar | undefined) {
  const market = MARKETS[venue]
  const phase = marketPhase(market, now, holidays, { extended: true })
  return {
    venue,
    market: market.label,
    status: phase.label,
    trading: phase.trading,
    localTime: isoInZone(now.getTime(), market.timeZone),
    timeZone: market.timeZone,
    ...(phase.extended ? { extendedHours: true } : {}),
    sessions: market.sessions.map((s) => ({
      name: s.name,
      open: clock(s.open),
      close: clock(s.close),
      ...(s.kind === 'extended' ? { extendedHours: true } : {}),
      ...(s.runsFor === 'next'
        ? { note: '屬於下一個交易日：週日晚上開始，週五晚上與休市日前一晚沒有' }
        : {}),
    })),
    holidaysKnown: holidays !== undefined && holidays.size > 0,
  }
}

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

const HUNDRED_MILLION = 1e8
const yi = (amount: number | null | undefined) =>
  amount == null ? null : round(amount / HUNDRED_MILLION, 2)

function compactQuote(quote: Quote | undefined, now: Date, holidays: HolidayCalendar | undefined) {
  if (!quote) return null
  const market = marketOf(quote.id)
  return {
    id: quote.id,
    name: quote.name,
    marketStatus: marketPhase(market, now, holidays).label,
    price: quote.price,
    change: round(change(quote)),
    changePercent: percent(changeRatio(quote)),
    high: quote.high,
    low: quote.low,
    quoteTime: quote.time > 0 ? isoInZone(quote.time, market.timeZone) : null,
    ...extendedView(quote),
  }
}

/** Net amounts in 億元; the finer rows only when the report has them (older ones do not). */
const groupNets = (flows: InstitutionalFlows) => ({
  foreign: yi(flows.foreign.net),
  trust: yi(flows.trust.net),
  dealer: yi(flows.dealer.net),
  ...(flows.dealerSelf && flows.dealerHedge
    ? { dealerSelf: yi(flows.dealerSelf.net), dealerHedge: yi(flows.dealerHedge.net) }
    : {}),
  total: yi(flows.total.net),
  ...(flows.foreignDealer ? { foreignDealerWithinDealer: yi(flows.foreignDealer.net) } : {}),
})

const FLOW_NOTE =
  '交易所當天下午公布，晚上可能再修正（看過 19:36 以後才改的），所以同一個交易日的數字，當天查的和隔天查的可能不同，也可能和當天的新聞不同。total = foreign + trust + dealer；dealer = dealerSelf + dealerHedge（較舊的報表沒有拆開）。foreignDealerWithinDealer（外資自營商）已含在 dealer 裡，不要再加進合計。'

const flowNet = (totals: InstitutionalTotals) => ({
  date: totals.date,
  ...groupNets(totals),
  totalBuy: yi(totals.total.buy),
  totalSell: yi(totals.total.sell),
  note: FLOW_NOTE,
})

const positionView = (p: FuturesPosition) => ({
  openNet: p.openNet,
  openLong: p.openLong,
  openShort: p.openShort,
  tradedNet: p.tradedNet,
  openNetValue億元: yi(p.openNetValue),
})

/**
 * The market at a glance for an LLM: live Taiwan indices with breadth and turnover, the
 * near-month futures and its basis, US indices, and the latest post-close positioning, each
 * dated. Unavailable parts are listed with their reason instead of failing the whole answer.
 */
export function overviewView(
  overview: MarketOverview,
  now: Date,
  calendars: ReadonlyMap<Venue, HolidayCalendar>,
) {
  const { quotes } = overview.quotes
  const stats = overview.stats.ok ? overview.stats.value : {}
  const quoteOf = (id: InstrumentId) => compactQuote(quotes[id], now, calendars.get(venueOf(id)))
  const taiex = quotes[TAIEX]
  const futures = quotes[TX_NEAR]
  const unavailable = (
    [
      ['stats', overview.stats],
      ['institutional', overview.institutional],
      ['tpexInstitutional', overview.tpexInstitutional],
      ['futuresInstitutional', overview.futuresInstitutional],
      ['putCall', overview.putCall],
      ['highsLows', overview.highsLows],
      ['maBreadth', overview.maBreadth],
    ] as const
  ).flatMap(([part, result]) => (result.ok ? [] : [{ part, reason: result.reason }]))

  return {
    asOf: isoInZone(now.getTime(), 'Asia/Taipei'),
    units: {
      amounts: '億元（新台幣），正數為買超',
      futures: '口；openNet 為未平倉淨多單（負數為淨空單）；openNetValue億元 是淨未平倉的契約金額',
      percent: '百分比',
      orderFlow:
        '本時段累計委買／委賣筆數與量：指數是全市場（張），期貨是該合約（口，日盤與夜盤各自累計；13:45 日盤收盤後就歸零重算，所以 13:45–15:00 與夜盤的數字只代表夜盤，不能和指數的全天數字比較）；trades 是成交筆數',
    },
    taiwan: {
      indices: [TAIEX, TPEX_INDEX].map((id) => {
        const extra = stats[id]
        return {
          ...quoteOf(id),
          turnover: yi(extra?.turnover),
          breadth: extra?.breadth ?? null,
          orderFlow: extra?.orderFlow ?? null,
        }
      }),
      futures: {
        ...quoteOf(TX_NEAR),
        openInterest: stats[TX_NEAR]?.openInterest ?? null,
        orderFlow: stats[TX_NEAR]?.orderFlow ?? null,
        basis: futures && taiex ? round(basis(futures, taiex), 2) : null,
        basisNote: '期貨減加權指數（點），正數為正價差；現貨收盤後是和收盤價比較',
      },
      highsLows: overview.highsLows.ok
        ? {
            newHigh20Days: overview.highsLows.value.high20,
            newHigh60Days: overview.highsLows.value.high60,
            newHigh240Days: overview.highsLows.value.high240,
            newLow240Days: overview.highsLows.value.low240,
            ...highsLowsDating(overview.highsLows.value.time, now, calendars.get('tse')),
            note: '上市加上櫃股票在 tradingDate 那天創 N 日新高、新低的家數（Yahoo 選股器，約 2,000 檔母體；只有 240 日新低）。盤中會變，asOf 是 Yahoo 的結果時間；四個數字各自更新，asOf 取最舊的。',
          }
        : null,
    },
    global: OVERVIEW_GLOBAL.map(quoteOf).filter((q) => q !== null),
    postClose: {
      note: '盤後資料：date 是資料所屬的交易日。當天的資料要收盤後才發布，所以盤中看到的是前一交易日。',
      institutional: overview.institutional.ok ? flowNet(overview.institutional.value) : null,
      tpexInstitutional: overview.tpexInstitutional.ok
        ? flowNet(overview.tpexInstitutional.value)
        : null,
      futuresInstitutional: overview.futuresInstitutional.ok
        ? {
            date: overview.futuresInstitutional.value.date,
            contract: '臺股期貨（TX，大台）',
            foreign: positionView(overview.futuresInstitutional.value.foreign),
            trust: positionView(overview.futuresInstitutional.value.trust),
            dealer: positionView(overview.futuresInstitutional.value.dealer),
          }
        : null,
      putCall: overview.putCall.ok
        ? {
            date: overview.putCall.value.date,
            volumeRatioPercent: percent(overview.putCall.value.volumeRatio),
            openInterestRatioPercent: percent(overview.putCall.value.openInterestRatio),
            putOpenInterest: overview.putCall.value.putOpenInterest,
            callOpenInterest: overview.putCall.value.callOpenInterest,
          }
        : null,
      maBreadth: overview.maBreadth.ok ? maBreadthView(overview.maBreadth.value) : null,
    },
    ...(unavailable.length > 0 ? { unavailable } : {}),
    ...(overview.quotes.failed.length > 0 ? { failedSources: overview.quotes.failed } : {}),
    ...(overview.quotes.fallbacks.length > 0
      ? { fallbackSources: overview.quotes.fallbacks.map(fallbackView) }
      : {}),
  }
}

/**
 * Which day the new-high counts are of, and whether they are behind: of an earlier day than the
 * latest session, or, once that session is over, from the middle of it. Not judged without the
 * holiday calendar (empty when TWSE failed), when a holiday would pass for the latest session.
 */
function highsLowsDating(time: number | null, now: Date, holidays: HolidayCalendar | undefined) {
  if (time === null) return { asOf: null, tradingDate: null }
  const { date, minutes } = zonedClock(new Date(time), TAIPEI)
  if (!holidays?.size) return { asOf: isoInZone(time, TAIPEI), tradingDate: date }
  const latest = latestSessionDate('tse', now, holidays)
  const close = Math.max(...MARKETS.tse.sessions.map((s) => s.close))
  const { trading } = marketPhase(MARKETS.tse, now, holidays)
  const reason =
    date < latest
      ? `至少有一個數字還是 ${date} 的，不是最近一個交易日 ${latest} 的。`
      : !trading && minutes < close
        ? `至少有一個數字是 ${date} 盤中的結果，不是收盤後的完整家數。`
        : null
  return {
    asOf: isoInZone(time, TAIPEI),
    tradingDate: date,
    ...(reason ? { stale: true, staleReason: reason } : {}),
  }
}

function maBreadthView(breadth: MaBreadth) {
  return {
    date: breadth.date,
    lines: breadth.lines.map(({ period, above, below }) => ({
      movingAverageDays: period,
      above,
      below,
      abovePercent: above + below > 0 ? percent(above / (above + below)) : null,
    })),
    note: '上市加上櫃股票在 date 那天收盤站上（above）、跌破（below）N 日均線的家數（Yahoo 選股器，約 2,000 檔，不分市場）；abovePercent = above ÷ (above + below)。比的是前一交易日收盤，所以盤中不會變。',
    ...(breadth.dateConfirmed
      ? {}
      : {
          dateNote:
            'date 是推定的：只有交易日 09:00–14:30 抓到的家數確定是前一交易日收盤的；收盤後約 15:00 到 22:00 Yahoo 逐台換成當天的收盤（中間會出現離譜的數字），22:00 以後推定為當天。休市表取不到時也是推定。date 可能差一個交易日。',
        }),
  }
}

export function fallbackView(fallback: MarketOverview['quotes']['fallbacks'][number]) {
  return {
    ...fallback,
    // The only fallback left is MIS for Taiwan securities (ADR 0018).
    note: `${fallback.from} 失敗，改用 ${fallback.to} 的報價；成交價可能落後數十秒到數分鐘。`,
  }
}

const ratioPercent = (ratio: number | null) => percent(ratio)

/**
 * A stock's post-close positioning for an LLM: lots everywhere, ratios as percent, streak signs
 * spelled out, and each half dated with whether today's figures are still to come.
 */
export function stockChipsView(
  id: InstrumentId,
  chips: StockChips,
  now: Date,
  holidays: HolidayCalendar | undefined,
) {
  const unavailable = (
    [
      ['institutional', chips.institutional],
      ['margin', chips.margin],
      ['holders', chips.holders],
      ['brokers', chips.brokers],
    ] as const
  ).flatMap(([part, result]) => (result.ok ? [] : [{ part, reason: result.reason }]))
  const published = (dataset: 'institutional' | 'margin', latest: string) => {
    const status = publicationStatus(dataset, latest, now, holidays)
    return {
      latestDate: status.latest,
      upToDate: status.upToDate,
      ...(status.upToDate ? {} : { expectedDate: status.expected }),
      ...(status.pending
        ? { todayPending: `${status.pending.date} 的資料預計 ${status.pending.dueBy} 後才有` }
        : {}),
    }
  }

  return {
    id,
    holidaysKnown: holidays !== undefined && holidays.size > 0,
    units: {
      volumes: '張',
      percent: '百分比',
      streak: '正數為連續買超天數，負數為連續賣超天數，0 表示最近一天買賣超為 0',
    },
    institutional: chips.institutional.ok
      ? {
          publication: published('institutional', chips.institutional.value.summary.date),
          summary: chips.institutional.value.summary,
          // Yahoo fills the holding in later than the day's trading (data-sources §11): show the
          // latest day that has one, with its date.
          ...latestHolding(chips.institutional.value.days),
          note: '外資推定不含外資自營商（Yahoo 未說明，尚未能驗證）；自營商含自行買賣與避險。net5、net20 是最近 5、20 個交易日的累計買賣超。',
          days: chips.institutional.value.days.map((day) => ({
            date: day.date,
            foreign: day.foreign.net,
            trust: day.trust.net,
            dealer: day.dealer.net,
            total: day.total.net,
          })),
        }
      : null,
    margin: chips.margin.ok
      ? {
          publication: published('margin', chips.margin.value.summary.date),
          summary: marginSummaryView(chips.margin.value.summary),
          note: '餘額是當日收盤後的張數；change5、change20 是和 5、20 個交易日前相比的增減。券資比 = 融券餘額 ÷ 融資餘額。',
          days: chips.margin.value.days.map((day) => ({
            date: day.date,
            marginBalance: day.margin.balance,
            shortBalance: day.short.balance,
            lendingBalance: day.lending.balance,
            offset: day.offset,
          })),
        }
      : null,
    holders: chips.holders.ok ? holdersView(chips.holders.value.concentration) : null,
    brokers: chips.brokers.ok ? brokersView(chips.brokers.value) : null,
    ...(unavailable.length > 0 ? { unavailable } : {}),
  }
}

const holderGroup = (g: { holders: number; ratio: number }) => ({
  holders: g.holders,
  ratioPercent: ratioPercent(g.ratio),
})

function holdersView(c: HolderConcentration) {
  return {
    date: c.date,
    note: '集保戶股權分散表，每週一次，date 是資料日期。ratioPercent 是占集保庫存股數的百分比。over400Lots 為 400 張以上（含 400,001 股起）、over1000Lots 為 1000 張以上、upTo10Lots 為 10 張以下（含 10 張）。',
    over400Lots: holderGroup(c.over400Lots),
    over1000Lots: holderGroup(c.over1000Lots),
    upTo10Lots: holderGroup(c.upTo10Lots),
    totalHolders: c.totalHolders,
  }
}

function marginSummaryView(summary: MarginSummary) {
  const { marginUsage, shortToMargin, ...lots } = summary
  return {
    ...lots,
    marginUsagePercent: ratioPercent(marginUsage),
    shortToMarginPercent: ratioPercent(shortToMargin),
  }
}

function latestHolding(days: readonly { date: string; foreignHolding: number | null }[]) {
  const day = days.findLast((d) => d.foreignHolding !== null)
  return {
    foreignHoldingPercent: ratioPercent(day?.foreignHolding ?? null),
    foreignHoldingDate: day?.date ?? null,
  }
}

const brokerFlowView = (b: { name: string; net: number }) => ({ name: b.name, net: b.net })

function brokersView(b: BrokerChips) {
  return {
    note: `Yahoo 主力進出（非官方）：每天只看得到買超、賣超各前 15 名的分點，單位張。days[].net 是當天前 15 大買超與前 15 大賣超分點的淨額合計，不是整檔股票的淨買賣（整檔恆為 0）。concentrationPercent = 逐日前 15 大買賣超分點淨額的加總 ÷ 同期成交量，正數表示買方力道大；N 日是逐日加總，不是用 N 日累計重新排名。branchTotals 是最近 days 天各分點的加總，只算分點有上榜的日子（daysRanked），沒上榜的日子買賣方向未知，所以不是上限也不是下限。`,
    ...(b.volumeError ? { concentrationUnavailable: b.volumeError } : {}),
    concentrationPercent: {
      day1: percent(b.concentration.day1),
      day5: percent(b.concentration.day5),
      day20: percent(b.concentration.day20),
    },
    branchTotals: {
      days: b.totalDays,
      buyers: b.topBuyers.map((t) => ({ name: t.name, net: t.net, daysRanked: t.days })),
      sellers: b.topSellers.map((t) => ({ name: t.name, net: t.net, daysRanked: t.days })),
    },
    days: b.days.map((day) => ({
      date: day.date,
      net: day.net,
      topBuyers: day.topBuyers.slice(0, 5).map(brokerFlowView),
      topSellers: day.topSellers.slice(0, 5).map(brokerFlowView),
    })),
  }
}

const futuresGroupView = (g: FuturesGroupSummary) => ({
  openNet: g.openNet,
  openNetChange1: g.openNetChange1,
  openNetChange5: g.openNetChange5,
  openNetChange20: g.openNetChange20,
  changeStreak: g.changeStreak,
  percentile: g.percentile,
  tradedNet: g.tradedNet,
  openNetValue億元: yi(g.openNetValue),
})

const optionsGroupView = (g: OptionsGroupBias) => ({
  callOpenNet: g.callOpenNet,
  putOpenNet: g.putOpenNet,
  callOpenNetValue億元: yi(g.callOpenNetValue),
  putOpenNetValue億元: yi(g.putOpenNetValue),
  bullishValue億元: yi(g.bullishValue),
})

const CONTRACT_NAMES: Record<string, string> = {
  TXF: '臺股期貨（大台）',
  MXF: '小型臺指（小台）',
  TMF: '微型臺指（微台）',
}

/** Institutional futures and options positioning for an LLM: lots, 億元, dated, changes signed. */
export function derivativesView(contract: string, p: DerivativesPositioning) {
  const unavailable = (
    [
      ['futures', p.futures],
      ['options', p.options],
    ] as const
  ).flatMap(([part, result]) => (result.ok ? [] : [{ part, reason: result.reason }]))
  return {
    contract: CONTRACT_NAMES[contract] ?? contract,
    units: {
      contracts: '口',
      amounts: '欄位名稱帶 億元 的是新台幣億元',
      percentile: '0 到 1：date 那天的淨未平倉在 historyFrom 起每一天之中的位置，1 是最偏多',
      changeStreak: '淨未平倉連續增加（正）或減少（負）的天數',
    },
    note: '期交所盤後資料，date 是資料所屬的交易日。當天的未平倉約 14:45 才公布（觀察過兩天），之前看到的是前一交易日。',
    futures: p.futures.ok
      ? {
          date: p.futures.value.summary.date,
          historyFrom: p.futures.value.summary.historyFrom,
          historyDays: p.futures.value.summary.historyDays,
          foreign: futuresGroupView(p.futures.value.summary.foreign),
          trust: futuresGroupView(p.futures.value.summary.trust),
          dealer: futuresGroupView(p.futures.value.summary.dealer),
          days: p.futures.value.days.map((d) => ({
            date: d.date,
            foreignOpenNet: d.foreign.openNet,
            trustOpenNet: d.trust.openNet,
            dealerOpenNet: d.dealer.openNet,
          })),
        }
      : null,
    options: p.options.ok
      ? {
          date: p.options.value.latest.date,
          note: '臺指選擇權（TXO）三大法人，買權與賣權分開。openNet 是買方減賣方的未平倉口數；金額是權利金價值，不是契約名目金額。bullishValue億元 = 買權淨金額 − 賣權淨金額，正數偏多（坊間常用的讀法，不是官方指標）。',
          foreign: optionsGroupView(p.options.value.latest.foreign),
          trust: optionsGroupView(p.options.value.latest.trust),
          dealer: optionsGroupView(p.options.value.latest.dealer),
          days: p.options.value.days.map((d) => ({
            date: d.date,
            foreignCallOpenNet: d.call.foreign.openNet,
            foreignPutOpenNet: d.put.foreign.openNet,
            foreignBullishValue億元: yi(d.call.foreign.openNetValue - d.put.foreign.openNetValue),
          })),
        }
      : null,
    ...(unavailable.length > 0 ? { unavailable } : {}),
  }
}

const expiryKind = (expiry: string) =>
  expiry.includes('W') ? '週選（週三到期）' : expiry.includes('F') ? '週選（週五到期）' : '月選'

/** TXO open-interest structure per expiry for an LLM. */
export function optionsStructureView(structure: OptionsStructure) {
  return {
    date: structure.date,
    units: { openInterest: '口', strike: '指數點' },
    note: '臺指選擇權各到期日的未平倉結構（一般交易時段收盤）。已排除 date 當天到期的序列，和期交所 Put/Call 比的算法一致。maxPain 是讓買方總履約價值最小的結算價；callWalls、putWalls 是未平倉最多的履約價。putCallRatioPercent 用未平倉計算。',
    expiries: structure.expiries.map((e) => ({
      expiry: e.expiry,
      kind: expiryKind(e.expiry),
      expiryDate: e.expiryDate,
      callOpenInterest: e.callOpenInterest,
      putOpenInterest: e.putOpenInterest,
      putCallRatioPercent: percent(e.putCallRatio),
      maxPain: e.maxPain,
      callWalls: e.callWalls,
      putWalls: e.putWalls,
    })),
  }
}

const MARKET_NAMES = { twse: '上市（證交所）', tpex: '上櫃（櫃買中心）' } as const
const PERIOD_NAMES = { d: '日', w: '週（週一到週五）', m: '月' } as const

/** Institutional totals over days, weeks or months for an LLM: 億元, dated, with the paging cursor. */
export function institutionalHistoryView(
  market: ListingMarket,
  period: ReportPeriod,
  page: InstitutionalHistoryPage,
) {
  const sum = (pick: (r: InstitutionalReport) => number) =>
    yi(page.reports.reduce((total, r) => total + pick(r), 0))
  return {
    market: MARKET_NAMES[market],
    period: PERIOD_NAMES[period],
    units: { amounts: '億元（新台幣），正數為買超' },
    note: `${FLOW_NOTE} 由新到舊；休市日、整週休市的週，以及交易所還沒公布的期間（例如週一查本週）不列出。週、月合計由交易所計算，本週、本月是到目前為止。每次最多 20 期；要更早的資料，把 next 當成 latest 再查一次。資料從 ${institutionalHistoryStart(market)} 開始，那天所在、不完整的一週或一月不列。`,
    rows: page.reports.map((r) => ({
      ...('date' in r ? { date: r.date } : { from: r.from, to: r.to }),
      ...groupNets(r),
    })),
    sum: {
      foreign: sum((r) => r.foreign.net),
      trust: sum((r) => r.trust.net),
      dealer: sum((r) => r.dealer.net),
      total: sum((r) => r.total.net),
    },
    next: page.next,
  }
}

/** Put/call ratios over a span for an LLM: percents, oldest first, with the paging cursor. */
export function putCallHistoryView(history: PutCallHistory) {
  return {
    units: { ratios: '百分比：賣權 ÷ 買權', openInterest: '口' },
    note: '臺指選擇權 Put/Call 比，期交所 dlPcRatioDown，由舊到新，只列交易日。未平倉比不含當天到期的序列。要更早的資料，把 next 當成 to 再查一次；資料從 2001-12-24（臺指選擇權上市）開始。',
    days: history.days.map((d) => ({
      date: d.date,
      openInterestRatioPercent: percent(d.openInterestRatio),
      volumeRatioPercent: percent(d.volumeRatio),
      putOpenInterest: d.putOpenInterest,
      callOpenInterest: d.callOpenInterest,
    })),
    next: history.next,
  }
}

/** Yahoo's weekly major holders for an LLM: percents, newest first, with the paging cursor. */
export function majorHolderView(id: InstrumentId, page: MajorHolderPage) {
  return {
    id,
    units: { holders: '人', ratios: '百分比' },
    note: '每週一筆，由新到舊；日期是那週最後一個交易日。majorHolders 是持股超過 1,000 張（集保第 15 級）的人數。ETF 沒有千張大戶資料；來源偶爾缺週，缺的週是 null，不是 0。要更早的資料，把 next 當成 to 再查一次；千張大戶從 2019-12 開始。來源是 Yahoo 股市。',
    weeks: page.weeks.map((w) => ({
      date: w.date,
      majorHolders: w.majorHolders,
      majorPercent: percent(w.majorRatio),
      foreignPercent: percent(w.foreignRatio),
      directorPercent: percent(w.directorRatio),
    })),
    next: page.next,
  }
}

/** TDCC's full weekly brackets for an LLM, newest first, with the paging cursor. */
export function distributionHistoryView(id: InstrumentId, page: DistributionHistoryPage) {
  return {
    id,
    units: { holders: '人', shares: '股（ETF 是受益單位）', ratios: '百分比' },
    note: '集保戶股權分散表，每週一筆，由新到舊；date 是集保的資料日（那週最後一個營業日）。level 1 是 1–999 股，15 是 1,000,001 股以上；1 張 = 1,000 股。missingWeeks 是週一到週五都查不到資料的週（週一日期），例如還沒上市。集保一次只給一檔一週，每週約 3 秒，最後營業日不是週五的週會多花幾秒；只看千張大戶的趨勢請用 get_major_holder_history，一次就有兩年。要更早的資料，把 next 當成 latest 再查一次；集保約保存三年，next 為 null 表示已到盡頭。',
    weeks: page.weeks.map((w) => ({
      date: w.date,
      totalHolders: w.totalHolders,
      levels: w.levels.map((l) => ({
        level: l.level,
        holders: l.holders,
        shares: l.shares,
        percent: percent(l.ratio),
      })),
    })),
    missingWeeks: page.missing,
    next: page.next,
  }
}

const 億 = (value: number | null): number | null => round(value === null ? null : value / 1e8, 2)

const EVENT_KIND: Record<CompanyEvent['kind'], string> = {
  dividend: '除權息',
  'earnings-call': '法說會',
  'shareholders-meeting': '股東會',
  'stop-lending': '停券（停止融券賣出）',
  other: '其他',
}

function eventView(event: CompanyEvent) {
  switch (event.kind) {
    case 'dividend':
      return {
        date: event.date,
        kind: EVENT_KIND.dividend,
        cash: event.cash,
        stock: event.stock,
        payDate: event.payDate,
      }
    case 'earnings-call':
      return {
        date: event.date,
        kind: EVENT_KIND['earnings-call'],
        at: event.at,
        scope: event.scope,
        place: event.place,
        information: event.information,
      }
    case 'shareholders-meeting':
      return {
        date: event.date,
        kind: EVENT_KIND['shareholders-meeting'],
        at: event.at,
        place: event.place,
        noTransfer: event.noTransfer,
      }
    case 'stop-lending':
      return { date: event.date, kind: EVENT_KIND['stop-lending'] }
    default:
      return { date: event.date, kind: event.label }
  }
}

export interface FundamentalsLimits {
  months: number
  quarters: number
  payouts: number
}

export function fundamentalsView(
  id: InstrumentId,
  f: Fundamentals,
  limits: FundamentalsLimits,
  asOf: string,
) {
  const unavailable = Object.entries(f).flatMap(([part, result]) =>
    result.ok ? [] : [{ part, reason: result.reason }],
  )
  const river = f.peRiver?.ok ? f.peRiver.value : null
  const riverMonths = river ? Math.min(12, river.months.length) : 0
  return {
    id,
    asOf,
    source: 'Yahoo 股市（非官方端點）',
    units: {
      revenue億元: '新台幣億元',
      Percent: '百分比，例如 59.71 是 +59.71%',
      eps: '元／股，單季（不是累計）',
      cash: '現金股利，元／股',
      stock: '股票股利，元／股（以面額計；面額 10 元時 1 元 = 每千股配 100 股）',
    },
    ...(f.revenue?.ok
      ? {
          monthlyRevenue: f.revenue.value.slice(0, limits.months).map((m) => ({
            month: m.month,
            revenue億元: 億(m.revenue),
            momPercent: percent(m.mom),
            yoyPercent: percent(m.yoy),
            ytd億元: 億(m.ytd),
            ytdYoyPercent: percent(m.ytdYoy),
          })),
        }
      : {}),
    ...(f.earnings?.ok
      ? {
          quarterly: f.earnings.value.slice(0, limits.quarters).map((q) => ({
            quarter: q.quarter,
            eps: q.eps,
            epsQoqPercent: percent(q.epsQoq),
            epsYoyPercent: percent(q.epsYoy),
            revenue億元: 億(q.revenue),
            revenueYoyPercent: percent(q.revenueYoy),
          })),
        }
      : {}),
    ...(f.dividends?.ok
      ? {
          dividends: {
            byPayYear: f.dividends.value.years.slice(0, limits.payouts).map((y) => ({
              year: y.year,
              // Yahoo's sums carry float noise in the fourth decimal (11.2496 for 11.25).
              cash: round(y.cash, 3),
              stock: round(y.stock, 3),
              cashYieldPercent: percent(y.cashYield),
            })),
            payouts: f.dividends.value.payouts.slice(0, limits.payouts).map((p) => ({
              fiscalYear: p.fiscalYear,
              period: p.period,
              upcoming: p.upcoming,
              cash: p.cash?.amount ?? null,
              cashExDate: p.cash?.exDate ?? null,
              cashPayDate: p.cash?.payDate ?? null,
              recoveryDays: p.cash?.recoveryDays ?? null,
              stock: p.stock?.amount ?? null,
              stockExDate: p.stock?.exDate ?? null,
              previousClose: p.previousClose,
              cashYieldPercent: percent(p.cashYield),
            })),
          },
        }
      : {}),
    ...(f.calendar?.ok ? { events: f.calendar.value.map(eventView) } : {}),
    ...(river
      ? {
          peRiver: {
            multiples: river.multiples,
            months: river.months.slice(-riverMonths).map((month, k) => {
              const i = river.months.length - riverMonths + k
              return {
                month,
                avgPrice: river.avgPrice[i] ?? null,
                eps4q: river.eps4q[i] ?? null,
                bands: river.bands.map((band) => band[i] ?? null),
              }
            }),
          },
        }
      : {}),
    ...(f.company?.ok ? { company: companyView(f.company.value) } : {}),
    ...(f.etf?.ok ? { etf: etfView(f.etf.value) } : {}),
    ...(f.etfHolders?.ok
      ? {
          etfHolders: {
            count: f.etfHolders.value.length,
            date: f.etfHolders.value[0]?.date ?? null,
            top: f.etfHolders.value.slice(0, limits.payouts).map((h) => ({
              etf: h.etf,
              name: h.name,
              weightPercent: percent(h.weight),
              totalAssets億元: 億(h.totalAssets),
            })),
          },
        }
      : {}),
    ...(unavailable.length > 0 ? { unavailable } : {}),
    note: '各清單由新到舊（peRiver 由舊到新，最近 12 個月；最後一個月還沒過完，avgPrice 是月初到今天的均價）。月營收在次月 10 日前公布，所以最新一個月可能還是上上個月。空陣列表示沒有這種資料（ETF 沒有營收與 EPS；新上市或沒配過股利的公司沒有股利），不是錯誤；失敗的部分列在 unavailable。upcoming 為 true 的股利已公告、除權息日在 asOf 之後：previousClose、cashYieldPercent、recoveryDays 都還沒有。股利依現金發放年度彙總（byPayYear），去年度第四季的股利會算在今年；發放年度在 asOf 之後或還沒過完的彙總可能不完整，也可能含還沒除息的金額。previousClose 是除息日前一個交易日的收盤；配股與配息不同天時，來源只給除權日前的收盤，這裡就是 null。recoveryDays 是除息後幾個交易日回到除息前收盤（填息），null 表示還沒填息或來源沒有。peRiver 的 bands 對應 multiples（本益比倍數）× 近四季 EPS；近四季 EPS 不是正數時沒有 bands。金融股的「營收」是淨收益，季增年增可能很大。company 是公司基本資料：shares 是已發行普通股數（市值 = shares × 股價，週轉率 = 成交股數 ÷ shares；台股成交量的單位是張，一張 1,000 股），ETF 沒有 shares 與 business。etf（只有 ETF 有）是資料卡：returns 的 pricePercent 是含息的市價報酬、navPercent 是淨值報酬，2 年以上（annualized: true）是年化報酬［推論］；前十大持股約一季揭露一次、產業權重約每週，各自附日期，不是今天的持股。etfHolders（只有個股有）是持有這檔股票的 ETF，依比重由高到低，最多列 payouts 筆，日期是 Yahoo 的資料日（約月底）。',
  }
}

function companyView(c: CompanyProfile) {
  const { capital, directorsHolding, updated, ...rest } = c
  return {
    ...rest,
    capital億元: 億(capital),
    directorsHoldingPercent: percent(directorsHolding),
    updated: updated === null ? null : isoInZone(updated, 'Asia/Taipei'),
  }
}

function etfView(e: EtfProfile) {
  return {
    fundName: e.fundName,
    issuer: e.issuer,
    benchmark: e.benchmark,
    category: e.category,
    inception: e.inception,
    totalAssets億元: 億(e.totalAssets),
    totalAssetsDate: e.totalAssetsDate,
    managementFeePercent: percent(e.managementFee),
    distribution: e.distribution,
    premiumDiscount: e.premiumDiscount
      ? { date: e.premiumDiscount.date, percent: percent(e.premiumDiscount.ratio) }
      : null,
    returns: {
      asOf: e.returns.asOf,
      periods: e.returns.periods.map((p) => ({
        period: p.period,
        annualized: p.annualized,
        pricePercent: percent(p.price),
        navPercent: percent(p.nav),
      })),
    },
    allocation: e.allocation
      ? {
          date: e.allocation.date,
          stockPercent: percent(e.allocation.stock),
          bondPercent: percent(e.allocation.bond),
          cashPercent: percent(e.allocation.cash),
          otherPercent: percent(e.allocation.other),
        }
      : null,
    industries: {
      date: e.industries.date,
      items: e.industries.items.map((i) => ({ name: i.name, weightPercent: percent(i.weight) })),
    },
    topHoldings: {
      date: e.topHoldings.date,
      items: e.topHoldings.items.map((h) => ({
        ...(h.id ? { id: h.id } : { code: h.code }),
        name: h.name,
        weightPercent: percent(h.weight),
      })),
    },
  }
}

const TAIPEI = MARKETS.tse.timeZone
const YAHOO_UNOFFICIAL = 'Yahoo 股市（非官方端點）'
const taipeiTime = (ms: number) => isoInZone(ms, TAIPEI)

function profileView(profile: VolumeProfile, price: number | null) {
  const summary = summarizeVolumeProfile(profile, price)
  const share = (volume: number) =>
    summary.total > 0 ? round((volume / summary.total) * 100, 2) : null
  const bin = (b: VolumeBin) => ({
    ...(profile.period === 'day' ? { price: b.from } : { priceFrom: b.from, priceTo: b.to }),
    volume: b.volume,
    sharePercent: share(b.volume),
  })
  const { around } = summary
  return {
    date: profile.date,
    totalVolume: summary.total,
    peak: summary.peak ? bin(summary.peak) : null,
    ...(around && price !== null
      ? {
          relativeToPrice: {
            price,
            aboveVolume: around.above,
            abovePercent: share(around.above),
            atVolume: around.at,
            atPercent: share(around.at),
            belowVolume: around.below,
            belowPercent: share(around.below),
          },
        }
      : {}),
    ...(profile.period === 'quarter'
      ? { support: profile.support, resistance: profile.resistance }
      : {}),
    bins: profile.bins.map(bin),
  }
}

export function volumeProfileView(
  id: InstrumentId,
  profiles: VolumeProfiles,
  quote: Quote | undefined,
  now: Date,
  holidays: HolidayCalendar | undefined,
) {
  const price = quote?.price ?? null
  const phase = marketPhase(marketOf(id), now, holidays)
  const unavailable = Object.entries(profiles).flatMap(([part, result]) =>
    result.ok ? [] : [{ part, reason: result.reason }],
  )
  return {
    id,
    asOf: isoInZone(now.getTime(), TAIPEI),
    source: YAHOO_UNOFFICIAL,
    marketStatus: phase.label,
    trading: phase.trading,
    price,
    volumeUnit: '張',
    ...(profiles.day.ok ? { day: profileView(profiles.day.value, price) } : {}),
    ...(profiles.quarter.ok ? { quarter: profileView(profiles.quarter.value, price) } : {}),
    ...(unavailable.length > 0 ? { unavailable } : {}),
    note: 'day 是 date 這個交易日每個成交過的價位與累計量（盤中即時，只比報價落後幾秒）；quarter 是近一季（約三個月，含 date 當天的成交）分成 10 個價格區間，support、resistance 是 Yahoo 算的支撐、壓力價。bins 由高價到低價。來源沒有內外盤（買賣方向）的拆分。relativeToPrice 把量分成在 price（目前成交價）之上、剛好在 price（區間包含 price 也算）與之下。sharePercent 是佔該期間總量的百分比。資料屬於哪一天以 date 為準。',
  }
}

export function tradeSnapshotsView(
  id: InstrumentId,
  run: TradeSnapshotRun,
  offset: number,
  now: Date,
) {
  const rows = run.snapshots
  const time = taipeiTime
  const newest = rows[0]
  const oldest = rows.at(-1)
  const largest = rows.reduce<(typeof rows)[number] | undefined>(
    (best, row) => (!best || row.volume > best.volume ? row : best),
    undefined,
  )
  return {
    id,
    asOf: time(now.getTime()),
    source: YAHOO_UNOFFICIAL,
    volumeUnit: '張',
    rowsInDay: run.total,
    offset,
    ...(newest && oldest && largest
      ? {
          window: {
            from: time(oldest.time),
            to: time(newest.time),
            volume: rows.reduce((sum, row) => sum + row.volume, 0),
            rowPriceHigh: Math.max(...rows.map((row) => row.price)),
            rowPriceLow: Math.min(...rows.map((row) => row.price)),
            largest: { time: time(largest.time), price: largest.price, volume: largest.volume },
          },
        }
      : {}),
    snapshots: rows.map((row) => ({
      time: time(row.time),
      price: row.price,
      change: round(row.change),
      volume: row.volume,
    })),
    next: run.next,
    note: '每一列是 5 秒內成交的彙總，不是逐筆成交：volume 是那 5 秒的總量，price 是那 5 秒的一個代表價（推測是最後成交價，未證實）：同一個 5 秒裡的其他成交價不會出現，所以要看各價位的量請用 get_volume_profile。沒有成交的 5 秒不列出。由新到舊。推測 09:00:05 那一列含開盤集合競價、13:30:00 那一列是收盤集合競價。來源沒有買賣方向（不知道是外盤還是內盤成交）。change 是對當天參考價的漲跌（平常是昨收，除權息日是除權息參考價）。window 是這次回傳的列的彙總：volume 是總量；rowPriceHigh、rowPriceLow 只是各列代表價的最高、最低，實際成交的高低可能更極端。rowsInDay 是這個交易日到目前的列數。要更早的列，把 next 當 offset 再查一次；盤中翻頁時新的成交會讓下一頁和這一頁重疊幾列（time 相同就是同一列），不會漏列。',
  }
}

/** What `get_sector_constituents` looked up: a sector (with its market) or a group. */
export type GroupTarget =
  | { kind: 'sector'; name: string; market: 'tse' | 'otc' }
  | { kind: 'concept' | 'conglomerate' | 'electronics'; name: string }
  | {
      kind: 'cmoney'
      name: string
      group: CmoneyGroup
      date: string | null
      unknownCodes: string[]
    }

export const GROUP_KIND_NAMES = {
  sector: '類股',
  concept: '概念股',
  conglomerate: '集團股',
  electronics: '電子產業細分',
  cmoney: 'CMoney 族群',
} as const

export const CMONEY_FAMILY_NAMES: Record<CmoneyGroupKind, string> = {
  concept: '概念',
  industry: '細產業',
  conglomerate: '集團',
}

/** A CMoney group's own index change, dated (`null` date: could not be told). */
function cmoneyIndexView(group: CmoneyGroup, date: string | null) {
  if (!group.change) return null
  return {
    date,
    dayChangePercent: percent(group.change.day),
    weekChangePercent: percent(group.change.week),
    monthChangePercent: percent(group.change.month),
  }
}

const CMONEY_INDEX_NOTE =
  'CMoney 的族群指數漲跌（CMoney 自編，推測依市值加權，不是成分的簡單平均）；date 是這組數字所屬的交易日：CMoney 盤中顯示前一交易日、收盤後某個時刻才換成當天，date 是 null 時表示無法確定。週、月漲跌的計算區間 CMoney 沒有說明。'

/** Members' figures of the trading day before, for a group asked for before the open. */
export interface PreviousSession {
  /** The trading day the figures are of. */
  date: string
  /** Members whose figures come from the exchange's closing table instead of the quote. */
  filled: InstrumentId[]
  /** Members the exchange states no change for on that day. */
  notCompared: InstrumentId[]
  failed: { market: ListingVenue; reason: string }[]
}

export function groupMembersView(
  target: GroupTarget,
  quotes: readonly Quote[],
  limit: number,
  now: Date,
  holidays: HolidayCalendar | undefined,
  extraNote?: string,
  previous: PreviousSession | null = null,
) {
  const breadth = groupBreadth(quotes)
  const phase = marketPhase(MARKETS.tse, now, holidays)
  const latest = Math.max(0, ...quotes.map((q) => q.time))
  const members = quotes
    .map((quote) => ({ quote, ratio: changeRatio(quote) }))
    .toSorted((a, b) => (b.ratio ?? -Infinity) - (a.ratio ?? -Infinity))
  return {
    kind: target.kind,
    kindName: GROUP_KIND_NAMES[target.kind],
    name: target.name,
    ...(target.kind === 'sector' ? { market: MARKETS[target.market].label } : {}),
    asOf: isoInZone(now.getTime(), TAIPEI),
    marketStatus: phase.label,
    trading: phase.trading,
    tradingDate: previous?.date ?? (latest > 0 ? dateInZone(latest, TAIPEI) : null),
    quotesAt: latest > 0 ? isoInZone(latest, TAIPEI) : null,
    source:
      target.kind === 'cmoney' ? '成分：CMoney 股市爆料同學會；報價：Yahoo 股市' : 'Yahoo 股市',
    ...(target.kind === 'cmoney'
      ? {
          family: CMONEY_FAMILY_NAMES[target.group.kind],
          groupIndex: cmoneyIndexView(target.group, target.date),
          ...(target.unknownCodes.length > 0 ? { unlistedCodes: target.unknownCodes } : {}),
        }
      : {}),
    count: quotes.length,
    breadth: {
      traded: breadth.traded,
      up: breadth.up,
      down: breadth.down,
      flat: breadth.flat,
      // The closing tables do not say which members were at their limit.
      limitUp: previous?.filled.length ? null : breadth.limitUp,
      limitDown: previous?.filled.length ? null : breadth.limitDown,
      meanChangePercent: percent(breadth.meanChange),
      medianChangePercent: percent(breadth.medianChange),
    },
    volumeUnit: '張',
    members: members.slice(0, limit).map(({ quote, ratio }) => ({
      id: quote.id,
      name: quote.name,
      price: quote.price,
      changePercent: percent(ratio),
      volume: quote.volume,
      limitState: limitState(quote),
    })),
    ...(members.length > limit ? { omitted: members.length - limit } : {}),
    ...(previous?.notCompared.length ? { notCompared: previous.notCompared } : {}),
    ...(previous?.failed.length ? { previousSessionUnavailable: previous.failed } : {}),
    note: [
      previous?.filled.length
        ? `還沒開盤，數字是前一個交易日 ${previous.date} 的：來源已經清掉價格的成分，改用交易所當天的收盤與漲跌，沒有漲跌停的資料（limitUp、limitDown、limitState 是 null）。`
        : '',
      previous?.notCompared.length
        ? `notCompared 的成分在 ${previous.date} 除權息，或前一天沒有成交，交易所不給漲跌，不列入 breadth。`
        : '',
      previous?.failed.length
        ? 'previousSessionUnavailable 的市場沒有取得前一個交易日的收盤，那些成分可能沒有數字。'
        : '',
      'tradingDate 是漲跌所屬的交易日（盤中就是今天；開盤前、收盤後、休市日是最近一個交易日）。quotesAt 是成分中最新一筆報價的時間。members 依漲跌幅由高到低，最多 limit 檔；breadth 用全部成分計算。meanChangePercent 是成分漲跌幅的簡單平均（每檔權重相同，不是指數），medianChangePercent 是中位數。還沒有成交的成分不列入 breadth。',
      target.kind === 'sector'
        ? ''
        : target.kind === 'cmoney'
          ? `成分是 CMoney 的分類（只有代號，用證券清單對應上市或上櫃；清單找不到的列在 unlistedCodes）。groupIndex 是${CMONEY_INDEX_NOTE}`
          : '概念股、集團股、電子產業細分是 Yahoo 的分類，包含上市與上櫃，不含興櫃股，沒有指數。',
      extraNote ?? '',
    ]
      .filter(Boolean)
      .join(''),
  }
}

/** `get_sector_constituents` with an id: the concepts a stock is in, as far as Yahoo says. */
export function conceptsOfView(id: InstrumentId, result: ConceptsOf, now: Date) {
  return {
    id,
    asOf: isoInZone(now.getTime(), TAIPEI),
    source: 'Yahoo 股市',
    complete: result.complete,
    concepts: result.concepts.map((g) => ({
      name: g.group.name,
      changePercent: percent(g.changeRatio),
      monthChangePercent: percent(g.monthChangeRatio),
    })),
    note: [
      result.complete
        ? '不到 Yahoo 的上限 5 個，應是這檔股票所屬的全部概念股。'
        : `Yahoo 最多回 5 個：這檔所屬概念中最近一個交易日（盤中就是今天）漲跌幅最好的 5 個，可能還屬於其他概念；要確認某個概念有沒有它，帶 name 查那一組的成分。`,
      'changePercent 是 Yahoo 算的有成交成分漲跌幅的簡單平均（含興櫃股）；monthChangePercent 是成分近 20 個交易日（今天收盤對 20 個交易日前收盤）漲跌幅的簡單平均。',
      result.concepts.length === 0 ? 'ETF 與沒有被 Yahoo 歸入任何概念的股票會是空的。' : '',
    ]
      .filter(Boolean)
      .join(''),
  }
}

export function groupListView(
  kind: GroupTarget['kind'],
  names: readonly { name: string; market?: 'tse' | 'otc' }[],
  top: GroupChange[] | string | null,
) {
  return {
    kind,
    kindName: GROUP_KIND_NAMES[kind],
    count: names.length,
    groups: names.map((g) => (g.market ? { name: g.name, market: g.market } : g.name)),
    ...(Array.isArray(top)
      ? {
          topConcepts: top.map((g) => ({
            name: g.group.name,
            changePercent: percent(g.changeRatio),
          })),
        }
      : typeof top === 'string'
        ? { topConceptsUnavailable: top }
        : {}),
    note:
      kind === 'concept'
        ? '帶 name 再查一次可取得成分與強弱。topConcepts 是 Yahoo 列出最近一個交易日（盤中就是今天）漲跌幅最好的 5 個概念，changePercent 是有成交成分漲跌幅的簡單平均；全部概念的強弱排行用 get_group_ranking。'
        : '帶 name 再查一次可取得成分與今天的強弱。',
  }
}

type RankKey = 'day' | 'week' | 'month'

/** Ranks rows by `key`, `null` always last whichever the order. */
function rankBy<T>(rows: T[], value: (row: T) => number | null, order: 'desc' | 'asc'): T[] {
  const sign = order === 'desc' ? -1 : 1
  return rows.toSorted((a, b) => {
    const x = value(a)
    const y = value(b)
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
    return sign * (x - y)
  })
}

/** `get_group_ranking` for Yahoo's concepts: live, equal-weighted. */
export function yahooRankingView(
  ranking: ConceptRanking,
  sortBy: Exclude<RankKey, 'week'>,
  order: 'desc' | 'asc',
  limit: number,
  now: Date,
) {
  const value = (g: GroupChange) => (sortBy === 'day' ? g.changeRatio : g.monthChangeRatio)
  const rows = rankBy(ranking.concepts, value, order)
  return {
    source: 'Yahoo 股市概念股',
    asOf: isoInZone(now.getTime(), TAIPEI),
    sortBy,
    order,
    count: ranking.concepts.length,
    groups: rows.slice(0, limit).map((g) => ({
      name: g.group.name,
      dayChangePercent: percent(g.changeRatio),
      month20ChangePercent: percent(g.monthChangeRatio),
    })),
    ...(ranking.missing.length > 0 ? { missing: ranking.missing } : {}),
    note: [
      'dayChangePercent 是最近一個交易日（盤中就是今天、即時）有成交成分漲跌幅的簡單平均；month20ChangePercent 是成分近 20 個交易日漲跌幅的簡單平均（收盤後驗證是今天收盤對 20 個交易日前收盤；盤中是否用即時價未查）。兩者都是 Yahoo 計算，含興櫃股；不是指數。沒有成交的組排在最後。',
      ranking.missing.length > 0
        ? `missing 是這次沒取到的概念（${ranking.failed > 0 ? `${ranking.failed} 個請求失敗，` : ''}或成分異動），不代表漲跌為零。`
        : '',
      '要看一組的成分用 get_sector_constituents（kind: concept）。',
    ]
      .filter(Boolean)
      .join(''),
  }
}

/** `get_group_ranking` for CMoney's concepts or finer industries: their index changes, dated. */
export function cmoneyRankingView(
  { groups, date }: DatedCmoneyGroups,
  family: Exclude<CmoneyGroupKind, 'conglomerate'>,
  sortBy: RankKey,
  order: 'desc' | 'asc',
  limit: number,
  now: Date,
) {
  const ofFamily = groups.filter((g) => g.kind === family && g.change)
  const rows = rankBy(ofFamily, (g) => g.change?.[sortBy] ?? null, order)
  return {
    source: 'CMoney 股市爆料同學會',
    family: CMONEY_FAMILY_NAMES[family],
    date,
    asOf: isoInZone(now.getTime(), TAIPEI),
    sortBy,
    order,
    count: ofFamily.length,
    groups: rows.slice(0, limit).map((g) => ({
      name: g.name,
      members: g.codes.length,
      dayChangePercent: percent(g.change?.day ?? null),
      weekChangePercent: percent(g.change?.week ?? null),
      monthChangePercent: percent(g.change?.month ?? null),
    })),
    note: `${CMONEY_INDEX_NOTE}要看一組的成分與即時強弱用 get_sector_constituents（kind: cmoney，name 用這裡的名稱）。`,
  }
}

/** `get_sector_constituents` with kind cmoney and no name: CMoney's group names by family. */
export function cmoneyListView({ groups, date }: DatedCmoneyGroups) {
  const families = (['concept', 'industry', 'conglomerate'] as const).map((family) => {
    const names = groups.filter((g) => g.kind === family).map((g) => g.name)
    return { family: CMONEY_FAMILY_NAMES[family], count: names.length, names }
  })
  return {
    kind: 'cmoney',
    kindName: GROUP_KIND_NAMES.cmoney,
    source: 'CMoney 股市爆料同學會',
    indexDate: date,
    families,
    note: '帶 name 再查一次可取得成分與即時強弱；各族群指數的漲跌排行用 get_group_ranking（source: cmoney）。集團沒有族群指數。',
  }
}
