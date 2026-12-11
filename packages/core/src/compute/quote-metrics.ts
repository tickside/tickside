import type { EtfNav } from '../domain/etf'
import type { OrderFlow, QuoteExtras } from '../domain/fundamentals'
import { venueOf, type InstrumentId } from '../domain/instrument'
import {
  crossesMidnight,
  latestFuturesSession,
  taipeiDate,
  type HolidayCalendar,
} from '../domain/market'
import type { Quote } from '../domain/quote'

/** Day range relative to the previous close, e.g. 0.035 for a 3.5 % swing. */
export function amplitude(quote: Quote): number | null {
  if (quote.high === null || quote.low === null || quote.prevClose === 0) return null
  return (quote.high - quote.low) / quote.prevClose
}

export type LimitState = 'limit-up' | 'limit-down' | null

/** Whether the last trade sits at a daily price limit (Taiwan stocks and futures have them). */
export function limitState(quote: Quote): LimitState {
  if (quote.price === null) return null
  if (quote.limitUp !== null && quote.price >= quote.limitUp) return 'limit-up'
  if (quote.limitDown !== null && quote.price <= quote.limitDown) return 'limit-down'
  return null
}

/**
 * Futures minus spot in index points (正價差 when positive). Outside the spot session this
 * compares against the spot close, which the caller should say: the night session's "basis" is
 * the move since the close plus the basis at the close.
 */
export function basis(futures: Quote, spot: Quote): number | null {
  if (futures.price === null || spot.price === null) return null
  return futures.price - spot.price
}

/**
 * Today's volume over the previous trading day's (今量／昨量), e.g. 0.6 at midday. Not
 * time-adjusted, so it rises through the session. Both volumes must be in the same unit and
 * cover the same session: a futures quote in the night session counts only the night.
 */
export function volumeVsPrevious(volume: number | null, prevVolume: number | null): number | null {
  if (volume === null || prevVolume === null || prevVolume <= 0) return null
  return volume / prevVolume
}

/** Cumulative bid volume over ask volume (委買／委賣), from a market's or contract's order flow. */
export function bidAskRatio(flow: OrderFlow): number | null {
  return flow.askVolume > 0 ? flow.bidVolume / flow.askVolume : null
}

/**
 * A live price against an ETF's estimated NAV, minus one (折溢價). The issuer's own premium is
 * against the price it last saw; this one uses a fresher quote.
 */
export function premiumToNav(price: number | null, nav: number): number | null {
  if (price === null || nav <= 0) return null
  return price / nav - 1
}

export interface NavPremium {
  /** Price over estimated NAV, minus one; `null` without a price. */
  value: number | null
  /** From the live quote (newer than the issuer's own figure), not the issuer's. */
  live: boolean
}

/**
 * 折溢價 of a Taiwan ETF: from the live quote when it belongs to the same Taipei day as the
 * estimate, else the issuer's own figure, so a price is never set against another day's estimate
 * (the next morning's first trade against yesterday's NAV).
 */
export function navPremium(nav: EtfNav, quote?: Pick<Quote, 'price' | 'time'>): NavPremium {
  if (
    quote?.price != null &&
    nav.time > 0 &&
    taipeiDate(new Date(quote.time)) === taipeiDate(new Date(nav.time))
  ) {
    return { value: premiumToNav(quote.price, nav.estimatedNav), live: true }
  }
  return { value: nav.premium, live: false }
}

/** 外盤 over 內盤 + 外盤 (0–1); `null` without both, or when nothing traded at either side. */
export function outsideShare(inside: number | null, outside: number | null): number | null {
  if (inside === null || outside === null || inside + outside <= 0) return null
  return outside / (inside + outside)
}

/**
 * Each value's share of their sum, e.g. a sector's share of the listed sectors' turnover. A
 * `null` value stays out of the sum and gets `null`; so does everything while the sum is 0.
 */
export function sharesOfTotal(values: readonly (number | null)[]): (number | null)[] {
  const total = values.reduce<number>((sum, value) => sum + (value ?? 0), 0)
  return values.map((value) => (value === null || total <= 0 ? null : value / total))
}

/**
 * Intraday figures derived from a quote and its {@link QuoteExtras}: one definition for every
 * surface (the extension's watchlist columns and detail page), including when a figure is
 * withheld and why.
 */
export interface IntradayFigures {
  /** Volume-weighted average price today. */
  avgPrice: number | null
  /** See {@link outsideShare}. */
  outsideShare: number | null
  /** Previous trading day's volume, in the quote's unit. */
  prevVolume: number | null
  /** 今量／昨量; `null` when either is missing or the two do not cover comparable sessions. */
  volumeRatio: number | null
  /**
   * Futures after the day session: `prevVolume` is the latest 日盤 (the night belongs to the next
   * trading day, data-sources §8.1), and today's volume counts only the night, so the ratio is
   * withheld.
   */
  futuresNight: boolean
}

export function intradayFigures(
  id: InstrumentId,
  quote: Quote | undefined,
  extras: QuoteExtras | null | undefined,
  at: Date,
  holidays?: HolidayCalendar,
): IntradayFigures {
  const futuresNight = venueOf(id) === 'fut' && crossesMidnight(latestFuturesSession(at, holidays))
  const prevVolume = extras?.prevVolume ?? null
  return {
    avgPrice: extras?.avgPrice ?? null,
    outsideShare: outsideShare(extras?.inside ?? null, extras?.outside ?? null),
    prevVolume,
    volumeRatio: futuresNight ? null : volumeVsPrevious(quote?.volume ?? null, prevVolume),
    futuresNight,
  }
}

/**
 * Market value (市值, TWD) at `price` with `shares` issued; `null` without either. Yahoo's own
 * figure uses the previous close (data-sources §13.1), this one the price given.
 */
export function marketValue(shares: number | null, price: number | null): number | null {
  return shares === null || price === null || shares <= 0 ? null : shares * price
}

/**
 * Turnover (週轉率): the share of the issued shares traded, as a ratio. `volumeLots` is in 張
 * (1,000 shares), the Taiwan quote's unit.
 */
export function turnoverRate(volumeLots: number | null, shares: number | null): number | null {
  return volumeLots === null || shares === null || shares <= 0 ? null : (volumeLots * 1000) / shares
}
