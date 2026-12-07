import type { TdccQuerySession } from '../data/sources/tdcc/query'
import { fetchYahooHolderStats, HOLDER_STATS_FROM } from '../data/sources/yahoo/holder-stats'
import type { HolderWeek, ShareholderDistribution } from '../domain/chips'
import { parseInstrumentId, venueOf, type InstrumentId } from '../domain/instrument'
import { taipeiDate } from '../domain/market'

// docs/research/tdcc-history-frontier.md: major holders come from Yahoo two years per request;
// TDCC's full brackets come one week per request, from its query form.

const DAY_MS = 86_400_000
const shift = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay()
const mondayOf = (date: string) => shift(date, -((weekday(date) + 6) % 7))

function listedCode(id: InstrumentId): string {
  const venue = venueOf(id)
  if (venue !== 'tse' && venue !== 'otc') {
    throw new RangeError(`shareholder data exists only for Taiwan securities, not ${id}`)
  }
  return parseInstrumentId(id).code
}

export interface MajorHolderPage {
  /** Newest first. A week Yahoo skipped is missing or has `null` figures. */
  weeks: HolderWeek[]
  /** The `to` for the two years before this page; `null` at Yahoo's start. */
  next: string | null
}

/** Major holders and holding ratios for the two years ending at `to` (default today). */
export async function fetchMajorHolderHistory(
  id: InstrumentId,
  { to, now = new Date(), signal }: { to?: string; now?: Date; signal?: AbortSignal } = {},
): Promise<MajorHolderPage> {
  listedCode(id)
  const end = to ?? taipeiDate(now)
  const start = shift(end, -729)
  const from = start < HOLDER_STATS_FROM ? HOLDER_STATS_FROM : start
  const weeks =
    end < HOLDER_STATS_FROM ? [] : await fetchYahooHolderStats(id, { from, to: end }, signal)
  return { weeks, next: from > HOLDER_STATS_FROM ? shift(from, -1) : null }
}

/**
 * The days to ask TDCC for the week starting on `monday`. A week TDCC lists has its one date;
 * a week older than the list is tried from Friday back to Monday, since its last business day
 * may be any of them (2024-02-07 and 2025-04-02 were Wednesdays: data-sources §7.2); a week
 * inside the listed range but not listed had no business day.
 */
export function distributionCandidates(listed: readonly string[], monday: string): string[] {
  const sunday = shift(monday, 6)
  const date = listed.find((d) => d >= monday && d <= sunday)
  if (date) return [date]
  const oldest = listed.at(-1)
  if (oldest !== undefined && monday > oldest) return []
  return [4, 3, 2, 1, 0].map((days) => shift(monday, days))
}

export interface DistributionHistoryPage {
  /** Newest first. */
  weeks: ShareholderDistribution[]
  /** Mondays of weeks TDCC had nothing for on any weekday, although it has older weeks. */
  missing: string[]
  /** The `latest` for the next older page; `null` once TDCC has nothing older. */
  next: string | null
}

/** Two empty weeks in a row past TDCC's list: its range (about three years) has ended. */
const END_AFTER_EMPTY_WEEKS = 2

/**
 * Requests one page may spend: at TDCC's pace (one per three seconds) about 45 seconds. A page
 * that would go over ends early and its `next` resumes where it stopped.
 */
export const DISTRIBUTION_PAGE_REQUESTS = 15

/**
 * Up to `count` weeks of the full TDCC distribution going back from the week of `latest`
 * (default: the newest TDCC lists), newest first, within {@link DISTRIBUTION_PAGE_REQUESTS}
 * requests. A week usually costs one request; an older week whose Friday was closed costs one
 * more per day tried, and an empty week five. Before taking two empty weeks as the end of TDCC's
 * range, a week known to have data is asked again, and the empty weeks are replayed in a new
 * session if it fails, so an expired session cannot end the history early.
 */
export async function fetchDistributionHistory(
  id: InstrumentId,
  session: TdccQuerySession,
  {
    latest,
    count,
    maxRequests = DISTRIBUTION_PAGE_REQUESTS,
    signal,
  }: { latest?: string; count: number; maxRequests?: number; signal?: AbortSignal },
): Promise<DistributionHistoryPage> {
  const code = listedCode(id)
  const listed = await session.dates(signal)
  const oldest = listed.at(-1)!
  const first = mondayOf(latest ?? listed[0]!)
  const weeks: ShareholderDistribution[] = []
  const missing: string[] = []
  let spent = 0
  let emptyRun = 0
  let emptyStart = first
  let rechecked = false
  const ask = (date: string) => {
    spent++
    return session.query(code, date, signal)
  }
  // Stop before `monday`. An empty run past the list may yet prove to be the range's end, so
  // the next page asks it again, unless that would start this page over.
  const stop = (monday: string): DistributionHistoryPage => {
    const unsettled = emptyRun > 0 && shift(emptyStart, 6) < oldest && emptyStart !== first
    if (!unsettled) return { weeks, missing, next: shift(monday, 6) }
    return { weeks, missing: missing.slice(0, -emptyRun), next: shift(emptyStart, 6) }
  }

  let monday = first
  for (let asked = 0; asked < count; monday = shift(monday, -7)) {
    const candidates = distributionCandidates(listed, monday)
    if (candidates.length === 0) continue
    if (spent + candidates.length > maxRequests) return stop(monday)
    asked++
    let found: ShareholderDistribution | null = null
    for (const date of candidates) {
      found = await ask(date)
      if (found) break
    }
    if (found) {
      weeks.push(found)
      emptyRun = 0
      continue
    }
    missing.push(monday)
    if (emptyRun++ === 0) emptyStart = monday
    // Inside TDCC's list an empty week is a gap (a stock not yet listed), not the range's end.
    if (emptyRun < END_AFTER_EMPTY_WEEKS || shift(monday, 6) >= oldest) continue
    if (rechecked) {
      // The trailing empty weeks are past the source's end, not gaps in it.
      return { weeks, missing: missing.slice(0, -emptyRun), next: null }
    }
    if (spent + 1 > maxRequests) return stop(shift(monday, -7))
    rechecked = true
    // An expired session answers nothing, like the end of the range: ask a week known to have
    // data. If it answers, the empty weeks were real; if not, replay them in a new session.
    if (await ask(weeks.at(-1)?.date ?? listed[0]!)) {
      return { weeks, missing: missing.slice(0, -emptyRun), next: null }
    }
    session.reset()
    missing.splice(-emptyRun)
    asked -= emptyRun
    monday = shift(emptyStart, 7)
    emptyRun = 0
  }
  return stop(monday)
}
