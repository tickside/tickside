import type { InstrumentId } from './instrument'

/**
 * An ETF's intraday estimated net asset value (預估淨值) as its issuer publishes it through
 * TWSE MIS (data-sources.md §1.2). Issuers update on their own schedules.
 */
export interface EtfNav {
  /** The issuer's estimate of the NAV per unit right now. */
  estimatedNav: number
  /** The market price the issuer compared against. */
  price: number | null
  /** Price over estimated NAV, minus one: 0.0008 is a 0.08 % premium, negative a discount. */
  premium: number | null
  /** The last published (official) NAV, usually the previous trading day's. */
  prevNav: number | null
  /**
   * Units outstanding (已發行受益權單位總數) and the change from the previous day, as the issuer
   * publishes them (verified 2026-12-08 against Yuanta's 0050 PCF: 26,618,500,000, +21,000,000).
   */
  units: number | null
  unitsChange: number | null
  /** Epoch ms of the issuer's last update. */
  time: number
}

/** How often an ETF pays out, as Yahoo states it; `null` for one that does not distribute. */
export type DistributionFrequency = 'monthly' | 'quarterly' | 'semiannual' | 'annual'

/** A dated list of weights (ratios, `0.7085` for 70.85%). */
export interface DatedWeights<T> {
  /** `YYYY-MM-DD`, the day the weights describe. */
  date: string | null
  items: T[]
}

/** One return period: cumulative up to a year, annualized beyond (data-sources §16). */
export interface EtfReturn {
  period: '1w' | '1m' | '3m' | '6m' | 'ytd' | '1y' | '2y' | '3y' | '5y' | '10y'
  annualized: boolean
  /** Market-price total return as a ratio, dividends included. */
  price: number | null
  /** Net-asset-value return as a ratio. */
  nav: number | null
}

/**
 * A Taiwan-listed ETF's profile card (Yahoo `etfInfo`, data-sources §16): what it tracks, who
 * runs it, its cost and size, returns, and what it holds. Holdings are disclosed with a lag (the
 * top ten quarterly), so every list carries its own date.
 */
export interface EtfProfile {
  /** The fund's legal name (元大台灣卓越50證券投資信託基金). */
  fundName: string | null
  issuer: string | null
  /**
   * The prospectus benchmark: the index an index ETF tracks. An active ETF (`category` 主動型)
   * may name one too, as a yardstick it does not track (00981A: 發行量加權股價指數), or none
   * (00400A); `null` when blank.
   */
  benchmark: string | null
  /** 指數型、主動型、一般型股票…, as Yahoo words it. */
  category: string | null
  /** `YYYY-MM-DD`. */
  inception: string | null
  /** TWD. */
  totalAssets: number | null
  totalAssetsDate: string | null
  /** Ratio per year (`0.0032`). */
  managementFee: number | null
  distribution: DistributionFrequency | null
  returns: { asOf: string | null; periods: EtfReturn[] }
  /** The previous day's premium (+) or discount (−) of the price to the NAV, as a ratio. */
  premiumDiscount: { date: string | null; ratio: number } | null
  allocation: {
    date: string | null
    stock: number | null
    bond: number | null
    cash: number | null
    other: number | null
  } | null
  industries: DatedWeights<{ name: string; weight: number }>
  /** The ten largest holdings; `id` when the holding is a Taiwan security tickside knows. */
  topHoldings: DatedWeights<{ id: InstrumentId | null; code: string; name: string; weight: number }>
}

/** One ETF holding a stock (Yahoo `relatedETFs`). */
export interface EtfHolding {
  etf: InstrumentId
  name: string
  /** The stock's weight in the ETF, as a ratio. */
  weight: number
  /** The ETF's size, TWD. */
  totalAssets: number | null
  /** `YYYY-MM-DD`, the day the weight describes. */
  date: string | null
}
