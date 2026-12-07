import type { InstrumentId } from '@tickside/core/domain/instrument'
import { priceDecimals } from '@tickside/core/domain/tick'

const fixedFormats = new Map<number, Intl.NumberFormat>()
const fixedFormat = (digits: number) => {
  let format = fixedFormats.get(digits)
  if (!format) {
    format = new Intl.NumberFormat('zh-TW', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })
    fixedFormats.set(digits, format)
  }
  return format
}

/** Grouped price with a fixed number of decimals (two unless the instrument is known). */
export function formatPrice(value: number | null | undefined, digits = 2): string {
  return value == null ? '—' : fixedFormat(digits).format(value)
}

/** Price with the decimals the instrument's tick size calls for (`2,275`, `97.55`, `41,431`). */
export function formatPriceOf(id: InstrumentId, value: number | null | undefined): string {
  return formatPrice(value, priceDecimals(id, value))
}

/** A price formatter bound to one instrument, e.g. for chart axes. */
export function priceFormatterOf(id: InstrumentId): (value: number) => string {
  return (value) => formatPriceOf(id, value)
}

export function formatSigned(value: number | null | undefined, digits = 2): string {
  if (value == null) return '—'
  const sign = value > 0 ? '+' : value < 0 ? '−' : ''
  return `${sign}${fixedFormat(digits).format(Math.abs(value))}`
}

/** Price change with the instrument's decimals (enough for both the price and the reference). */
export function formatChangeOf(
  id: InstrumentId,
  value: number | null | undefined,
  reference: number,
): string {
  const digits = Math.max(priceDecimals(id, reference), priceDecimals(id, reference + (value ?? 0)))
  return formatSigned(value, digits)
}

export function formatPercent(ratio: number | null | undefined): string {
  return ratio == null ? '—' : `${formatSigned(ratio * 100)}%`
}

/** Unsigned percentage for magnitudes such as amplitude: 0.035 → 3.50%. */
export function formatMagnitude(ratio: number | null | undefined): string {
  return ratio == null ? '—' : `${(ratio * 100).toFixed(2)}%`
}

const compactFormat = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 1 })

/**
 * Large counts in Chinese units: 8,681 → 8,681; 23,681 → 2.4萬; 1,003,743,000 → 10億;
 * 3.6e12 → 3.6兆.
 */
export function formatCompact(value: number | null | undefined): string {
  if (value == null) return '—'
  const abs = Math.abs(value)
  if (abs >= 1e12) return `${compactFormat.format(value / 1e12)}兆`
  if (abs >= 1e8) return `${compactFormat.format(value / 1e8)}億`
  if (abs >= 1e4) return `${compactFormat.format(value / 1e4)}萬`
  return compactFormat.format(value)
}

/** Semantic text colour class for a price move. */
export function trendClass(value: number | null | undefined): string {
  if (value == null || value === 0) return 'text-flat'
  return value > 0 ? 'text-up' : 'text-down'
}
