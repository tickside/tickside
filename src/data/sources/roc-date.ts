/** ROC calendar date `1151203` (year 115 = 2026) → `2026-12-03`; `null` if malformed. */
export function rocToIso(value: string): string | null {
  const match = /^(\d{2,3})(\d{2})(\d{2})$/.exec(value.trim())
  if (!match) return null
  const [, year, month, day] = match
  return `${Number(year) + 1911}-${month}-${day}`
}

/** Numeric cell of TWSE / TPEx open data: `''`, `'-'`, `'N/A'` and the like mean no value. */
export function cellNumber(value: string | undefined): number | null {
  if (value === undefined) return null
  const n = Number(value.replaceAll(',', '').trim())
  return value.trim() !== '' && Number.isFinite(n) ? n : null
}
