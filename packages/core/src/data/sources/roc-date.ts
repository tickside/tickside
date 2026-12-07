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

/**
 * The span a TWSE / TPEx title states, `115年11月30日至115年12月04日` or `115年11月01日 ~
 * 115年11月30日…`; `null` without two dates.
 */
export function rocSpan(text: string): { from: string; to: string } | null {
  const dates = [...text.matchAll(/(\d{2,3})年(\d{2})月(\d{2})日/g)].map(
    ([, year, month, day]) => `${Number(year) + 1911}-${month}-${day}`,
  )
  const [from, to] = dates
  return from && to ? { from, to } : null
}
