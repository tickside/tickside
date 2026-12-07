export type CandlePeriod = '1m' | '5m' | '15m' | '30m' | '60m' | 'd' | 'w' | 'm'

export interface Candle {
  /**
   * Epoch seconds (UTC). Intraday bars carry the bar's close time, as Yahoo labels them, and the
   * last bar may still be forming (data-sources.md §2.1); for daily and longer bars read only the
   * date in the market's time zone.
   */
  time: number
  open: number
  high: number
  low: number
  close: number
  /** In the market's `volumeUnit` (張, 口, 股); indices in the source's own unit. */
  volume: number
}
