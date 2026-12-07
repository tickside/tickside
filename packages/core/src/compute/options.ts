import type { OptionsDaily } from '../domain/options'

export interface StrikeOpenInterest {
  strike: number
  call: number
  put: number
}

/**
 * The settlement price at which option holders would be paid least: for each strike S, the sum of
 * call OI × max(0, S − K) and put OI × max(0, K − S) over all strikes K. Candidates are the listed
 * strikes; ties go to the lower strike. `null` without open interest.
 */
export function maxPain(strikes: readonly StrikeOpenInterest[]): number | null {
  let best: number | null = null
  let bestPayout = Infinity
  const sorted = strikes.toSorted((a, b) => a.strike - b.strike)
  if (!sorted.some((k) => k.call > 0 || k.put > 0)) return null
  for (const { strike: s } of sorted) {
    let payout = 0
    for (const k of sorted) {
      payout += k.call * Math.max(0, s - k.strike) + k.put * Math.max(0, k.strike - s)
    }
    if (payout < bestPayout) {
      bestPayout = payout
      best = s
    }
  }
  return best
}

export interface ExpirySummary {
  expiry: string
  expiryDate: string
  callOpenInterest: number
  putOpenInterest: number
  /** Put OI ÷ call OI (a ratio), `null` without call OI. */
  putCallRatio: number | null
  maxPain: number | null
  /** Strikes with the most call / put open interest, largest first. */
  callWalls: { strike: number; openInterest: number }[]
  putWalls: { strike: number; openInterest: number }[]
}

/**
 * Per-expiry open-interest structure, nearest expiry first. Series expiring on the report's own
 * date are left out: they settle that day, and TAIFEX's put/call ratio excludes them too
 * (verified 2026-12-07, chips-frontier §3.1).
 */
export function summarizeExpiries(daily: OptionsDaily, walls = 3): ExpirySummary[] {
  const byExpiry = new Map<
    string,
    { expiryDate: string; strikes: Map<number, StrikeOpenInterest> }
  >()
  for (const s of daily.series) {
    if (s.expiryDate <= daily.date) continue
    const entry = byExpiry.get(s.expiry) ?? { expiryDate: s.expiryDate, strikes: new Map() }
    const strike = entry.strikes.get(s.strike) ?? { strike: s.strike, call: 0, put: 0 }
    strike[s.right] += s.openInterest
    entry.strikes.set(s.strike, strike)
    byExpiry.set(s.expiry, entry)
  }
  const top = (strikes: StrikeOpenInterest[], right: 'call' | 'put') =>
    strikes
      .filter((k) => k[right] > 0)
      .toSorted((a, b) => b[right] - a[right] || a.strike - b.strike)
      .slice(0, walls)
      .map((k) => ({ strike: k.strike, openInterest: k[right] }))
  return [...byExpiry.entries()]
    .map(([expiry, { expiryDate, strikes }]) => {
      const list = [...strikes.values()]
      const call = list.reduce((sum, k) => sum + k.call, 0)
      const put = list.reduce((sum, k) => sum + k.put, 0)
      return {
        expiry,
        expiryDate,
        callOpenInterest: call,
        putOpenInterest: put,
        putCallRatio: call > 0 ? Number((put / call).toFixed(6)) : null,
        maxPain: maxPain(list),
        callWalls: top(list, 'call'),
        putWalls: top(list, 'put'),
      }
    })
    .toSorted(
      (a, b) => a.expiryDate.localeCompare(b.expiryDate) || a.expiry.localeCompare(b.expiry),
    )
}
