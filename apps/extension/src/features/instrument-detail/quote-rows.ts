import {
  amplitude,
  marketValue,
  turnoverRate,
  type IntradayFigures,
} from '@tickside/core/compute/quote-metrics'
import type { CompanyProfile, QuoteExtras } from '@tickside/core/domain/fundamentals'
import {
  isEtf,
  parseInstrumentId,
  venueOf,
  type InstrumentId,
} from '@tickside/core/domain/instrument'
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
  /**
   * A Taiwan stock's issued shares (Yahoo `fundamental`, data-sources §13.1) and when Yahoo
   * updated them, for 市值 and 週轉率 (core `marketValue`, `turnoverRate`).
   */
  shares?: { count: number; updated: number | null } | null
}

/**
 * Whether 市值 and 週轉率 apply, before asking for the share count: a listed or OTC common stock
 * (four digits). Not an ETF (units, not shares), a preferred share (2881A: Yahoo has no share
 * count), a warrant or an ETN (six digits, no company facts at all).
 */
export function hasShareCount(id: InstrumentId): boolean {
  const venue = venueOf(id)
  return (
    (venue === 'tse' || venue === 'otc') && !isEtf(id) && /^\d{4}$/.test(parseInstrumentId(id).code)
  )
}

/**
 * The share count to value a stock with, from its company facts. A TDR (Yahoo's sector
 * 存託憑證: 9103, 9136, 911868) is left out: its count is the foreign company's whole share
 * capital, not the receipts listed here, and Yahoo itself gives TDRs no market value. The sector
 * is the source's own word for it, where a code rule (91xx) would be a convention to trust.
 */
export function sharesOf(
  profile: Pick<CompanyProfile, 'shares' | 'updated' | 'sector'> | null | undefined,
): QuoteRowsInput['shares'] {
  if (!profile?.shares || profile.sector === '存託憑證') return null
  return { count: profile.shares, updated: profile.updated }
}

const sharesStamp = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  month: 'numeric',
  day: 'numeric',
})

/** Every figure of the 報價 grid, in order. */
export function quoteRows(input: QuoteRowsInput): QuoteRow[] {
  const { instrumentId, quote: q, extras: x, figures: f, shares } = input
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
  // Yahoo quotes an index with volume; MIS, its fallback, does not, and the market's order
  // statistics carry it (same unit, verified 2026-12-10).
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
  const issued = shares
    ? `已發行 ${formatCompact(shares.count)} 股${
        shares.updated ? `（Yahoo ${sharesStamp.format(shares.updated)} 更新）` : ''
      }`
    : ''
  const turnover = shares && unit === '張' ? turnoverRate(volume, shares.count) : null
  if (turnover !== null) {
    rows.push({
      label: '週轉率',
      value: formatMagnitude(turnover),
      hint: `今天的成交量占已發行股數的比例：成交量（張）× 1,000 ÷ ${issued}`,
    })
  }
  if (x?.turnover != null) rows.push({ label: '成交值', value: `${formatCompact(x.turnover)}元` })
  // A thinly traded stock with no trade yet today still has a size: valued at the previous close.
  const traded = q.price !== null
  const value = shares ? marketValue(shares.count, q.price ?? q.prevClose) : null
  if (value !== null) {
    rows.push({
      label: '市值',
      value: `${formatCompact(value)}元`,
      hint: traded ? `成交價 × ${issued}` : `今天還沒有成交，以昨收計：昨收 × ${issued}`,
    })
  }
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
  return rows
}
