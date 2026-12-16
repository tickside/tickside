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

/**
 * TDCC's answer for the week starting on `monday`: its distribution, or `null` when TDCC had
 * nothing on any day {@link distributionCandidates} gives (none for a week with no business day).
 * One request when the week is listed or its Friday was open; up to five otherwise.
 */
export async function fetchDistributionWeek(
  id: InstrumentId,
  session: TdccQuerySession,
  listed: readonly string[],
  monday: string,
  signal?: AbortSignal,
  /**
   * Called when the week comes back empty, with the session that answered its first day (a
   * session reopened midway does not vouch for the days before it).
   */
  onEmpty?: (generation: number) => void,
): Promise<ShareholderDistribution | null> {
  const code = listedCode(id)
  let first: number | undefined
  for (const date of distributionCandidates(listed, monday)) {
    const found = await session.query(code, date, signal, (g) => (first ??= g))
    if (found) return found
  }
  if (first !== undefined) onEmpty?.(first)
  return null
}

/** Two empty weeks in a row, the older past TDCC's list: its range (about three years) ended. */
const END_AFTER_EMPTY_WEEKS = 2

/** Whether the week starting on `monday` is older than every week TDCC lists. */
const pastList = (monday: string, listed: readonly string[]) => shift(monday, 6) < listed.at(-1)!

/**
 * Where TDCC's range ends among `weeks` (newest first, `empty` unknown while not yet answered):
 * the empty run, from its first week to the week that made it the end (two empty weeks in a
 * row, the older past TDCC's list). Inside the list an empty week is a gap (a stock not yet listed), not the
 * end; `null` while no such run shows. A dead session answers nothing too, so confirm with
 * {@link recheckEmptyWeeks} before trusting it.
 */
export function distributionEndAt(
  weeks: readonly { monday: string; empty: boolean | undefined }[],
  listed: readonly string[],
): { from: number; to: number } | null {
  let start = 0
  for (let i = 0; i < weeks.length; i++) {
    const week = weeks[i]!
    if (week.empty !== true) {
      start = i + 1
      continue
    }
    if (i - start + 1 >= END_AFTER_EMPTY_WEEKS && pastList(week.monday, listed)) {
      return { from: start, to: i }
    }
  }
  return null
}

/**
 * TDCC's answers for `mondays`, weeks that came back empty: an expired session answers nothing,
 * like the end of the range. So `known`, a day TDCC has data for, is asked first.
 * - It answers: that session is alive, and the weeks it answered itself stay empty (one request).
 *   A week another session answered (`answeredIn`, from `fetchDistributionWeek`'s `onEmpty`:
 *   the session expired, was reset or handed over since) is asked again in this one.
 * - It does not: every week is asked again in a new session, the weeks a dead session answered
 *   being the run's older ones, listed or not.
 * Asking a week again is one request per listed week and up to five per week past the list (at
 * most two), so a recently listed stock's long run of listed empty weeks costs as many requests
 * again. It takes a session TDCC dropped, or one replaced while the run was asked (a page left
 * open past ten minutes, the popup and side panel taking turns): the price of not ending the
 * history early on a dead session's word (data-sources §7.2).
 */
export async function recheckEmptyWeeks(
  id: InstrumentId,
  session: TdccQuerySession,
  listed: readonly string[],
  {
    known,
    mondays,
    answeredIn,
    signal,
  }: {
    known: string
    mondays: readonly string[]
    /** The session each of `mondays` was answered in (`onEmpty`); omitted, all are trusted. */
    answeredIn?: readonly number[]
    signal?: AbortSignal
  },
): Promise<(ShareholderDistribution | null)[]> {
  let alive: number | undefined
  if (await session.query(listedCode(id), known, signal, (g) => (alive = g))) {
    const answers: (ShareholderDistribution | null)[] = []
    for (const [i, monday] of mondays.entries()) {
      const trusted = answeredIn === undefined || answeredIn[i] === alive
      answers.push(
        trusted ? null : await fetchDistributionWeek(id, session, listed, monday, signal),
      )
    }
    return answers
  }
  session.reset()
  const answers: (ShareholderDistribution | null)[] = []
  for (const monday of mondays) {
    answers.push(await fetchDistributionWeek(id, session, listed, monday, signal))
  }
  return answers
}

/**
 * Requests one page may spend: at TDCC's pace (one per three seconds) about 45 seconds. A page
 * that would go over ends early and its `next` resumes where it stopped.
 */
export const DISTRIBUTION_PAGE_REQUESTS = 15

/**
 * Up to `count` weeks of the full TDCC distribution going back from the week of `latest`
 * (default: the newest TDCC lists), newest first, within {@link DISTRIBUTION_PAGE_REQUESTS}
 * requests ({@link fetchDistributionWeek} gives each week's cost). The end of TDCC's range is
 * {@link distributionEndAt}, confirmed once by {@link recheckEmptyWeeks}; only when that finds
 * the session dead, or weeks answered in an earlier session, does the page go over budget, by the
 * weeks it asks again.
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
  listedCode(id)
  let spent = 0
  const counted: TdccQuerySession = {
    dates: (s) => session.dates(s),
    reset: () => session.reset(),
    query: (...args) => {
      spent++
      return session.query(...args)
    },
  }
  const listed = await session.dates(signal)
  const first = mondayOf(latest ?? listed[0]!)
  // Every week asked, newest first; the page is read off it.
  const asked: { monday: string; week: ShareholderDistribution | null; answeredIn?: number }[] = []
  let rechecked = false

  const page = (next: string | null, upTo = asked.length): DistributionHistoryPage => ({
    weeks: asked.slice(0, upTo).flatMap((a) => (a.week ? [a.week] : [])),
    missing: asked.slice(0, upTo).flatMap((a) => (a.week ? [] : [a.monday])),
    next,
  })
  const endAt = () =>
    distributionEndAt(
      asked.map((a) => ({ monday: a.monday, empty: a.week === null })),
      listed,
    )?.from ?? null
  // Stop before `monday`. Trailing empty weeks past the list may yet prove to be the range's
  // end, so the next page asks them again, unless that would start this page over.
  const stop = (monday: string): DistributionHistoryPage => {
    const run = asked.findLastIndex((a) => a.week !== null) + 1
    const unsettled = run < asked.length && run > 0 && pastList(asked.at(-1)!.monday, listed)
    return unsettled ? page(shift(asked[run]!.monday, 6), run) : page(shift(monday, 6))
  }

  let monday = first
  for (; asked.length < count; monday = shift(monday, -7)) {
    const candidates = distributionCandidates(listed, monday)
    if (candidates.length === 0) continue
    if (spent + candidates.length > maxRequests) return stop(monday)
    let answeredIn: number | undefined
    const answer = await fetchDistributionWeek(id, counted, listed, monday, signal, (g) => {
      answeredIn = g
    })
    asked.push({ monday, week: answer, answeredIn })
    const end = endAt()
    if (end === null) continue
    if (rechecked) return page(null, end)
    const run = asked.slice(end)
    if (spent + 1 > maxRequests) return stop(shift(monday, -7))
    rechecked = true
    const known = asked.findLast((a) => a.week !== null)?.week?.date ?? listed[0]!
    const answers = await recheckEmptyWeeks(id, counted, listed, {
      known,
      mondays: run.map((a) => a.monday),
      answeredIn: run.map((a) => a.answeredIn ?? -1),
      signal,
    })
    answers.forEach((week, i) => (asked[end + i]!.week = week))
    // Still the same empty run in a live or new session: the range has really ended.
    if (endAt() !== null) return page(null, endAt()!)
  }
  return stop(monday)
}
