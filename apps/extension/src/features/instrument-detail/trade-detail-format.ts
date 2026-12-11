import type { VolumeProfileSummary } from '@tickside/core/compute/trade-detail'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import type { Quote } from '@tickside/core/domain/quote'
import type { TradeSnapshot, VolumeProfile } from '@tickside/core/domain/trade-detail'
import { priceDecimals } from '@tickside/core/domain/tick'
import { formatPrice, formatSigned, trendClass } from '@/ui/format'

import { formatCount, inWan } from './chips/chips-format'
import { dayLabel } from './stamps'

/**
 * Display rules for 明細 and 分價 (DESIGN.md「明細」「分價」): pure, so the colouring, the limit
 * marks and the dates are tested without a page.
 */

/**
 * One number of decimals for a whole column of prices: the tick table gives 504 no decimals and
 * 499.5 one, and mixing them in a right-aligned column staggers the units digit (6488 trades
 * across 500). The reference price joins in, so a change column keeps the same decimals.
 */
export function columnDecimals(id: InstrumentId, prices: readonly number[]): number {
  return Math.max(0, ...prices.map((price) => priceDecimals(id, price)))
}

/** What the rows are compared against: the page's quote. */
export type PriceContext = Pick<Quote, 'price' | 'prevClose' | 'limitUp' | 'limitDown' | 'time'>

/**
 * The quote when it describes `day` (Taipei `YYYY-MM-DD`). Before the open the rows may still be
 * the previous day's while the quote has moved on (data-sources §15, unverified): its reference
 * and limit prices are then another day's, so rows are neither coloured by it nor marked.
 */
export function quoteOfDay(day: string, quote?: PriceContext): PriceContext | undefined {
  return quote && quote.time > 0 && taipeiDate(new Date(quote.time)) === day ? quote : undefined
}

export type LimitMark = 'up' | 'down' | null

/** Limit up or down, from the quote's limit prices (Yahoo's own flags are unreliable, §15). */
export function limitOf(price: number, quote?: PriceContext): LimitMark {
  if (!quote) return null
  if (quote.limitUp !== null && price >= quote.limitUp) return 'up'
  if (quote.limitDown !== null && price <= quote.limitDown) return 'down'
  return null
}

const clockFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Taipei',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

/** `10:35:05`, Taipei time. */
export const clockOf = (time: number) => clockFormat.format(time)

/**
 * The rows that may carry an auction, for the hover only: [推論, data-sources §15] the opening call
 * lands in the 09:00:05 row (with whatever traded in the next seconds) and the closing call is the
 * 13:30:00 row. Unconfirmed, so the clock stays on screen and the hover says "可能".
 */
export function sessionMark(time: number): '開盤' | '收盤' | null {
  const clock = clockOf(time)
  if (clock <= '09:00:05') return '開盤'
  if (clock >= '13:30:00') return '收盤'
  return null
}

export interface SnapshotRow {
  key: number
  /** `10:35:05`, Taipei time. */
  time: string
  timeHint: string
  price: string
  priceTone: string
  limit: LimitMark
  change: string
  volume: string
}

export function snapshotRows(
  rows: readonly TradeSnapshot[],
  id: InstrumentId,
  quote?: PriceContext,
): SnapshotRow[] {
  const digits = columnDecimals(id, [
    ...rows.map((row) => row.price),
    ...(quote ? [quote.prevClose] : []),
  ])
  return rows.map((row) => {
    const mark = sessionMark(row.time)
    const clock = clockOf(row.time)
    return {
      key: row.time,
      time: clock,
      timeHint:
        mark === '開盤'
          ? `${clock}：開盤後第一個 5 秒，可能含開盤集合競價的成交`
          : mark === '收盤'
            ? `${clock}：可能是收盤集合競價的成交`
            : `${clock} 前 5 秒的成交`,
      price: formatPrice(row.price, digits),
      priceTone: trendClass(row.change),
      limit: limitOf(row.price, quoteOfDay(taipeiDate(new Date(row.time)), quote)),
      change: formatSigned(row.change, digits),
      volume: formatCount(row.volume),
    }
  })
}

/**
 * The trading day a set of rows describes, when it is not `now`'s (before the open, or a holiday):
 * `12/10`. `null` when it is today, or there are no rows.
 */
export function otherDay(time: number | undefined, now: Date): string | null {
  if (time === undefined || !(time > 0)) return null
  return taipeiDate(new Date(time)) === taipeiDate(now) ? null : dayLabel(time)
}

/** `2026-12-10` → `12/10`. */
export const isoDay = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`

export interface ProfileRow {
  key: string
  label: string
  hint: string
  /** Text colour: the day's prices against the reference; the quarter's ranges are not coloured. */
  tone: string
  /** Bar colour: volume by the price's direction for the day, neutral for the quarter's ranges. */
  bar: string
  /** Bar length against the largest bin. */
  width: string
  volume: string
  share: string
  /** The bin the last trade is in. */
  current: boolean
  limit: LimitMark
}

/** Share of the total: `12%` from 10% up, `3.4%` under, `<0.1%` for a sliver. */
export function formatShare(ratio: number): string {
  if (!(ratio > 0)) return '0%'
  if (ratio < 0.001) return '<0.1%'
  const tenths = (ratio * 100).toFixed(1)
  // Decided on the rounded figure, so 9.97% reads `10%`, not `10.0%`.
  return Number(tenths) >= 10 ? `${Math.round(ratio * 100)}%` : `${tenths}%`
}

export function profileRows(
  profile: VolumeProfile,
  id: InstrumentId,
  quote?: PriceContext,
): ProfileRow[] {
  const volumes = profile.bins.map((bin) => bin.volume)
  const max = Math.max(1, ...volumes)
  const total = volumes.reduce((sum, v) => sum + v, 0)
  const wan = inWan(volumes)
  const day = profile.period === 'day'
  const price = quote?.price ?? null
  const dayQuote = quoteOfDay(profile.date, quote)
  const digits = columnDecimals(
    id,
    profile.bins.flatMap((bin) => [bin.from, bin.to]),
  )
  const fmt = (value: number) => formatPrice(value, digits)
  return profile.bins.map((bin) => {
    const label = day ? fmt(bin.from) : `${fmt(bin.from)}–${fmt(bin.to)}`
    const move = day && dayQuote ? bin.from - dayQuote.prevClose : null
    const share = total > 0 ? bin.volume / total : 0
    return {
      key: `${bin.from}-${bin.to}`,
      label,
      hint: `${day ? `成交在 ${label}` : `成交在 ${label} 之間`}：${formatCount(bin.volume)} 張，占 ${formatShare(share)}`,
      tone: day ? trendClass(move) : '',
      bar:
        move === null || move === 0
          ? 'bg-border-strong'
          : move > 0
            ? 'bg-volume-up'
            : 'bg-volume-down',
      width: `${(bin.volume / max) * 100}%`,
      volume: formatCount(bin.volume, wan),
      share: formatShare(share),
      current: price !== null && bin.from <= price && price <= bin.to,
      limit: day ? limitOf(bin.from, dayQuote) : null,
    }
  })
}

/** Where a price falls on the ladder (highest first): on a row, or at the edge between two. */
export interface LadderLine {
  row: number
  at: 'top' | 'middle' | 'bottom'
  /** Beyond every row: the view draws it on its own row past that edge, with its name. */
  beyond?: 'above' | 'below'
}

/**
 * The position of a reference line (參考價, Yahoo's 支撐 and 壓力) on a ladder whose rows run from
 * the highest price down. The rows are not a linear price axis, so the line goes through the row
 * whose range holds the price, else on the edge between the rows around it. A price beyond every
 * row is marked `beyond`: drawn on the edge alone it would read as just past the end row (2,110
 * over a ladder ending at 2,035), so the view gives it a row of its own. `null` without rows or a
 * price.
 */
export function ladderLine(
  bins: readonly { from: number; to: number }[],
  price: number | null | undefined,
): LadderLine | null {
  if (price == null || bins.length === 0) return null
  const within = bins.findIndex((bin) => bin.from <= price && price <= bin.to)
  if (within >= 0) return { row: within, at: 'middle' }
  const below = bins.findIndex((bin) => bin.to < price)
  if (below < 0) return { row: bins.length - 1, at: 'bottom', beyond: 'below' }
  return below === 0 ? { row: 0, at: 'top', beyond: 'above' } : { row: below, at: 'top' }
}

/**
 * Where the volume sits against the last trade: 「高於現價 13,278 張（81%）· 低於 1,093 張（7%）」.
 * Above is resistance from holders who bought higher; below is where buyers stepped in.
 */
export function aroundNote(summary: VolumeProfileSummary): string | null {
  const { around, total } = summary
  if (!around || !(total > 0)) return null
  const part = (lots: number) => `${formatCount(lots)} 張（${formatShare(lots / total)}）`
  return `高於現價 ${part(around.above)} · 低於 ${part(around.below)}`
}
