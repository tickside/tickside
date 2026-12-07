export type CandlePeriod = '1m' | '5m' | '15m' | '30m' | '60m' | 'd' | 'w' | 'm'

export interface Candle {
  /** Bar open time, epoch seconds (UTC). */
  time: number
  open: number
  high: number
  low: number
  close: number
  /** In the market's `volumeUnit` (張, 口, 股); indices in the source's own unit. */
  volume: number
}
