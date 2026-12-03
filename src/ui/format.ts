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

/** Semantic text colour class for a price move. */
export function trendClass(value: number | null | undefined): string {
  if (value == null || value === 0) return 'text-flat'
  return value > 0 ? 'text-up' : 'text-down'
}
