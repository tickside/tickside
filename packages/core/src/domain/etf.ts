/**
 * An ETF's intraday estimated net asset value (預估淨值) as its issuer publishes it through
 * TWSE MIS, about every 15 seconds in session (data-sources.md §1.2).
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
  /** Units outstanding (受益權單位數), and today's change from creations and redemptions. */
  units: number | null
  unitsChange: number | null
  /** Epoch ms of the issuer's last update. */
  time: number
}
