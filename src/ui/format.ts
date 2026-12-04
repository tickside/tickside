const priceFormat = new Intl.NumberFormat('zh-TW', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function formatPrice(value: number | null | undefined): string {
  return value == null ? '—' : priceFormat.format(value)
}

export function formatSigned(value: number | null | undefined, digits = 2): string {
  if (value == null) return '—'
  const sign = value > 0 ? '+' : value < 0 ? '−' : ''
  return `${sign}${Math.abs(value).toFixed(digits)}`
}

export function formatPercent(ratio: number | null | undefined): string {
  return ratio == null ? '—' : `${formatSigned(ratio * 100)}%`
}

/** Unsigned percentage for magnitudes such as amplitude: 0.035 → 3.50%. */
export function formatMagnitude(ratio: number | null | undefined): string {
  return ratio == null ? '—' : `${(ratio * 100).toFixed(2)}%`
}

const compactFormat = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 1 })

/** Large counts in Chinese units: 8,681 → 8,681; 23,681 → 2.4萬; 1,003,743,000 → 10億. */
export function formatCompact(value: number | null | undefined): string {
  if (value == null) return '—'
  const abs = Math.abs(value)
  if (abs >= 1e8) return `${compactFormat.format(value / 1e8)}億`
  if (abs >= 1e4) return `${compactFormat.format(value / 1e4)}萬`
  return compactFormat.format(value)
}

/** Semantic text colour class for a price move. */
export function trendClass(value: number | null | undefined): string {
  if (value == null || value === 0) return 'text-flat'
  return value > 0 ? 'text-up' : 'text-down'
}
