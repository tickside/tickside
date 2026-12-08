import { amplitude, type IntradayFigures } from '@tickside/core/compute/quote-metrics'
import type { QuoteExtras } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf } from '@tickside/core/domain/market'
import type { Quote } from '@tickside/core/domain/quote'
import {
  formatCompact,
  formatMagnitude,
  formatPercent,
  formatPriceOf,
  trendClass,
} from '@/ui/format'

export interface QuoteRow {
  label: string
  value: string
  tone?: string
  hint?: string
  note?: string
}

export interface QuoteRowsInput {
  instrumentId: InstrumentId
  quote: Quote
  extras?: QuoteExtras | null
  /** 昨量 and 今/昨量 (core `compute/quote-metrics.ts`). */
  figures?: IntradayFigures | null
  /** Taiwan stocks and indices, from daily history (core `week52Range`). */
  week52?: { high: number; low: number } | null
  /** An ETF's premium over its estimated NAV (core `navPremium`). */
  premium?: { value: number | null; live: boolean } | null
}

/** The figures a half zone keeps (ADR 0017); the rest wait for the expanded zone. */
const COMPACT = new Set([
  '開盤',
  '最高',
  '最低',
  '昨收',
  '均價',
  '成交量',
  '今/昨量',
  '振幅',
  '未平倉',
  '折溢價',
])

/** Every figure of the 報價 grid, in order; `compact` keeps the everyday ones. */
export function quoteRows(input: QuoteRowsInput, compact = false): QuoteRow[] {
  const { instrumentId, quote: q, extras: x, figures: f } = input
  const price = (value: number | null) => formatPriceOf(instrumentId, value)
  const unit = marketOf(instrumentId).volumeUnit
  const move = (value: number | null) => (value === null ? null : value - q.prevClose)
  const rows: QuoteRow[] = [
    { label: '開盤', value: price(q.open), tone: trendClass(move(q.open)) },
    { label: '最高', value: price(q.high), tone: trendClass(move(q.high)) },
    { label: '最低', value: price(q.low), tone: trendClass(move(q.low)) },
    { label: '昨收', value: price(q.prevClose) },
  ]
  if (x?.avgPrice != null) {
    rows.push({ label: '均價', value: price(x.avgPrice), tone: trendClass(move(x.avgPrice)) })
  }
  // MIS quotes an index without volume; the market's order statistics carry it.
  const volume = q.volume ?? x?.orderFlow?.tradedVolume ?? null
  if (volume !== null) rows.push({ label: '成交量', value: `${formatCompact(volume)} ${unit}` })
  if (f?.prevVolume != null) {
    // Futures: the night belongs to the next trading day, so after the day session the
    // "previous day" is the day session that just ended.
    rows.push(
      f.futuresNight
        ? {
            label: '日盤量',
            value: `${formatCompact(f.prevVolume)} ${unit}`,
            hint: '最近一個日盤的成交量。夜盤屬於下一個交易日，上方的成交量只算夜盤',
          }
        : {
            label: '昨量',
            value: `${formatCompact(f.prevVolume)} ${unit}`,
            hint: '前一個交易日的成交量',
          },
    )
  }
  if (f?.volumeRatio != null) {
    rows.push({
      label: '今/昨量',
      value: `${Math.round(f.volumeRatio * 100)}%`,
      hint: '今天的成交量是昨量的幾 %。沒有依時間校正：盤中會一路上升，收盤後才是全天的比較',
    })
  }
  if (x?.turnover != null) rows.push({ label: '成交值', value: `${formatCompact(x.turnover)}元` })
  rows.push({ label: '振幅', value: formatMagnitude(amplitude(q)) })
  if (x?.openInterest != null) {
    rows.push({ label: '未平倉', value: `${formatCompact(x.openInterest)} ${unit}` })
  }
  const premium = input.premium
  if (premium) {
    const word =
      premium.value === null || premium.value === 0 ? '' : premium.value > 0 ? '溢價' : '折價'
    rows.push({
      label: '折溢價',
      value: formatPercent(premium.value),
      note: word,
      hint: premium.live
        ? '成交價 ÷ 預估淨值 − 1，用即時成交價計算。正數是溢價（市價高於淨值），負數是折價；預估淨值在「基本 › 概況」'
        : '發行商公布的折溢價。正數是溢價（市價高於淨值），負數是折價；預估淨值在「基本 › 概況」',
    })
  }
  if (q.limitUp !== null) rows.push({ label: '漲停', value: price(q.limitUp), tone: 'text-up' })
  if (q.limitDown !== null) {
    rows.push({ label: '跌停', value: price(q.limitDown), tone: 'text-down' })
  }
  const year = input.week52
  if (year) {
    const hint = '近 52 週（約 250 個交易日）含今天的'
    rows.push({ label: '52週高', value: price(year.high), hint: `${hint}最高價` })
    rows.push({ label: '52週低', value: price(year.low), hint: `${hint}最低價` })
  }
  return compact ? rows.filter((row) => COMPACT.has(row.label)) : rows
}

/**
 * Whether every figure fits in `fit` cells, counting the late ones (52週高低 from daily history,
 * an ETF's premium from its NAV) as present whether or not they have arrived. Decided without
 * them, so the grid does not switch from full to compact when they land, and the daily history
 * is fetched only when the full grid will show it.
 */
export function fitsAllFigures(
  input: Omit<QuoteRowsInput, 'week52' | 'premium'>,
  fit: number,
  expect: { week52: boolean; premium: boolean },
): boolean {
  const late = (expect.week52 ? 2 : 0) + (expect.premium ? 1 : 0)
  return quoteRows(input).length + late <= fit
}
