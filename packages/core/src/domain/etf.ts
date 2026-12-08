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
   * Units outstanding (受益權單位數) and today's change, inferred from magnitudes (0050:
   * 26.6 billion, +21 million); not checked against an issuer's own figures.
   */
  units: number | null
  unitsChange: number | null
  /** Epoch ms of the issuer's last update. */
  time: number
}
