/**
 * The watchlist as terminal text (work mode, TerminalTable.vue): each column of columns.ts as a
 * fixed-width string, under a header that avoids market words. The data and the columns are the
 * normal table's; only the drawing differs.
 */
import { amplitude } from '@tickside/core/compute/quote-metrics'
import type { IntradayFigures } from '@tickside/core/compute/quote-metrics'
import type { TechnicalSnapshot } from '@tickside/core/compute/technical'
import type { Candle } from '@tickside/core/domain/candle'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf, sessionBounds } from '@tickside/core/domain/market'
import { changeRatio, type Quote } from '@tickside/core/domain/quote'
import { formatPriceOf } from '@/ui/format'

/** Header text (with the column's own label in its hover) and width in characters. */
export const TERMINAL_COLUMNS: Readonly<Record<string, { label: string; width: number }>> = {
  sparkline: { label: 'TREND', width: 8 },
  price: { label: 'VALUE', width: 9 },
  change: { label: 'DELTA', width: 7 },
  volume: { label: 'COUNT', width: 7 },
  open: { label: 'FIRST', width: 9 },
  high: { label: 'MAX', width: 9 },
  low: { label: 'MIN', width: 9 },
  prevClose: { label: 'PREV', width: 9 },
  amplitude: { label: 'SPAN', width: 6 },
  avgPrice: { label: 'MEAN', width: 9 },
  outsideShare: { label: 'RATIO', width: 5 },
  prevVolume: { label: 'PCOUNT', width: 7 },
  volumeRatio: { label: 'LOAD', width: 5 },
  ma20Gap: { label: 'DRIFT', width: 7 },
  return5d: { label: 'D5', width: 7 },
  range52w: { label: 'RANGE', width: 7 },
}

const BLOCKS = '▁▂▃▄▅▆▇█'

/**
 * Values as a row of block characters, `width` long at most: each character is the last value of
 * its slice, scaled between the lowest and highest value (and `baseline`, when given, so a line
 * entirely above yesterday's close does not touch the floor).
 */
export function blockSparkline(
  values: readonly number[],
  width: number,
  baseline?: number,
): string {
  if (values.length < 2) return ''
  const slices = Math.min(width, values.length)
  const points = Array.from({ length: slices }, (_, i) => {
    const end = Math.round(((i + 1) * values.length) / slices) - 1
    return values[end]!
  })
  const all = baseline == null ? points : [...points, baseline]
  const low = Math.min(...all)
  const high = Math.max(...all)
  if (high === low) return BLOCKS[3]!.repeat(slices)
  return points
    .map((v) => BLOCKS[Math.round(((v - low) / (high - low)) * (BLOCKS.length - 1))]!)
    .join('')
}

/** `+0.83`, `-0.21`, `0.00`: a ratio as a percent without the sign `%`, ASCII minus. */
export function signedPercent(ratio: number | null | undefined): string {
  if (ratio == null) return '-'
  const text = Math.abs(ratio * 100).toFixed(2)
  if (text === '0.00') return text
  return ratio > 0 ? `+${text}` : `-${text}`
}

const countFormat = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
const count = (value: number | null | undefined) =>
  value == null ? '-' : countFormat.format(value)
const whole = (ratio: number | null | undefined) =>
  ratio == null ? '-' : `${Math.round(ratio * 100)}`
const price = (id: InstrumentId, value: number | null | undefined) =>
  value == null ? '-' : formatPriceOf(id, value).replaceAll('−', '-')

/** The latest session's closes (futures 1m data spans the night and day sessions). */
function sessionCloses(id: InstrumentId, bars: readonly Candle[]): number[] {
  const last = bars.at(-1)
  if (!last) return []
  const bounds = sessionBounds(marketOf(id), new Date(last.time * 1000))
  const start = bounds ? bounds.start.getTime() / 1000 : bars[0]!.time
  return bars.filter((bar) => bar.time >= start).map((bar) => bar.close)
}

export interface CellInput {
  id: InstrumentId
  quote?: Quote
  intraday?: readonly Candle[]
  technical?: TechnicalSnapshot
  figures?: IntradayFigures
}

/** One column's text for one row (`-` where there is no value). */
export function cellText(column: string, { id, quote, intraday, technical, figures }: CellInput) {
  if (column === 'sparkline') {
    return intraday ? blockSparkline(sessionCloses(id, intraday), 8, quote?.prevClose) : ''
  }
  if (!quote) return '-'
  switch (column) {
    case 'price':
      return price(id, quote.price)
    case 'change':
      return signedPercent(changeRatio(quote))
    case 'volume':
      return count(quote.volume)
    case 'open':
      return price(id, quote.open)
    case 'high':
      return price(id, quote.high)
    case 'low':
      return price(id, quote.low)
    case 'prevClose':
      return price(id, quote.prevClose)
    case 'amplitude': {
      const value = amplitude(quote)
      return value == null ? '-' : (value * 100).toFixed(2)
    }
    case 'avgPrice':
      return price(id, figures?.avgPrice)
    case 'outsideShare':
      return whole(figures?.outsideShare)
    case 'prevVolume':
      return count(figures?.prevVolume)
    case 'volumeRatio':
      return whole(figures?.volumeRatio)
    case 'ma20Gap':
      return signedPercent(technical?.ma20Gap)
    case 'return5d':
      return signedPercent(technical?.return5d)
    case 'range52w':
      return whole(technical?.range52w)
    default:
      return '-'
  }
}
