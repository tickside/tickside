import { amplitude, limitState } from '@tickside/core/compute/quote-metrics'
import { bollinger, kd, macd, rsi, sma, type Series } from '@tickside/core/compute/indicators'
import type { Candle, CandlePeriod } from '@tickside/core/domain/candle'
import type { DirectoryEntry } from '@tickside/core/domain/directory'
import { isIndex, venueOf, type InstrumentId, type Venue } from '@tickside/core/domain/instrument'
import { marketOf, marketPhase, MARKETS, type HolidayCalendar } from '@tickside/core/domain/market'
import { change, changeRatio, type PriceLevel, type Quote } from '@tickside/core/domain/quote'
import type { Ranking, RankingKind } from '@tickside/core/domain/ranking'

import { dateInZone, isoInZone } from './time'

/**
 * Turns core's records into what an LLM reads: every number carries its unit in its name or a
 * sibling field, percentages are percent (not ratios), times are in the market's own zone with
 * the offset, and the market's state is spelled out (ADR 0012).
 */

/** Rounds away float noise such as 93.25 − 96.4 = −3.1500000000000057. */
export const round = (value: number | null, digits = 4): number | null =>
  value === null || !Number.isFinite(value) ? null : Number(value.toFixed(digits))

const percent = (ratio: number | null): number | null =>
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

export function quoteView(quote: Quote, now: Date, holidays: HolidayCalendar | undefined) {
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
  }
}

export const MA_PERIODS = [5, 10, 20, 60, 120, 240] as const
export const INDICATORS = [
  ...MA_PERIODS.map((period) => `ma${period}` as const),
  'bollinger',
  'kd',
  'macd',
  'rsi',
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
}

const DAILY_OR_LONGER: ReadonlySet<CandlePeriod> = new Set(['d', 'w', 'm'])
const DAY_MS = 86_400_000

/**
 * Whether the last bar is still forming. Intraday bars are labelled with their close time
 * (data-sources §2.1), so one that closes after `now` is unfinished; a daily or longer bar is
 * unfinished while the market trades in the period it covers.
 */
function lastBarInProgress(
  period: CandlePeriod,
  last: Candle,
  now: Date,
  trading: boolean,
  timeZone: string,
): boolean {
  if (!DAILY_OR_LONGER.has(period)) return last.time * 1000 > now.getTime()
  if (!trading) return false
  const barDate = dateInZone(last.time * 1000, timeZone)
  const today = dateInZone(now.getTime(), timeZone)
  if (period === 'd') return barDate === today
  if (period === 'm') return barDate.slice(0, 7) === today.slice(0, 7)
  return Date.parse(today) - Date.parse(barDate) < 7 * DAY_MS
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
      last !== undefined && lastBarInProgress(period, last, now, trading, market.timeZone),
    note: DAILY_OR_LONGER.has(period)
      ? '日、週、月 K 只給日期。lastBarInProgress 為 true 時，最後一根是盤中還沒收完的 K 棒，收盤價是目前價。指標不足期數時為 null。'
      : '分 K 的 time 是 K 棒的「結束」時間，例如 30 分 K 的 09:30 涵蓋 09:00–09:30。lastBarInProgress 為 true 時，最後一根還沒走完。指標不足期數時為 null。',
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

export function rankingView(kind: RankingKind, market: 'tse' | 'otc', ranking: Ranking) {
  const institutional = INSTITUTIONAL.has(kind)
  return {
    kind,
    market: MARKETS[market].label,
    asOf: ranking.asOf > 0 ? isoInZone(ranking.asOf, 'Asia/Taipei') : null,
    note: institutional
      ? '法人買賣超是前一交易日盤後的資料；price、changePercent 為前一交易日收盤。netBuy 單位是張。'
      : '盤中即時排行。volume 單位是張，turnover 單位是新台幣元。',
    entries: ranking.entries.map((entry, index) => ({
      rank: index + 1,
      id: entry.id,
      name: entry.name,
      price: entry.price,
      change: round(entry.change),
      changePercent: percent(entry.changeRatio),
      volume: entry.volume,
      turnover: entry.turnover,
      amplitudePercent: percent(entry.amplitude),
      ...(institutional ? { netBuy: entry.netBuy } : {}),
      limitState: entry.limitUp ? 'limit-up' : entry.limitDown ? 'limit-down' : null,
    })),
  }
}

export function marketStatusView(venue: Venue, now: Date, holidays: HolidayCalendar | undefined) {
  const market = MARKETS[venue]
  const phase = marketPhase(market, now, holidays)
  return {
    venue,
    market: market.label,
    status: phase.label,
    trading: phase.trading,
    localTime: isoInZone(now.getTime(), market.timeZone),
    timeZone: market.timeZone,
    sessions: market.sessions.map((s) => ({
      name: s.name,
      open: clock(s.open),
      close: clock(s.close),
    })),
    holidaysKnown: holidays !== undefined && holidays.size > 0,
  }
}

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
