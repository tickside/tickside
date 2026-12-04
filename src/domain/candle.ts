export type CandlePeriod = '1m' | '5m' | '15m' | '30m' | '60m' | 'd' | 'w' | 'm'

export interface Candle {
  /** Bar open time, epoch seconds (UTC). */
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}
