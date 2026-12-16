import type { ShareholderDistribution } from '../../../domain/chips'
import { SourceError } from '../../http/errors'
import { createRateLimiter, sharedLimiterStore } from '../../http/rate-limiter'
import { requestPage } from '../../http/request'
import { rocToIso } from '../roc-date'
import { TDCC_SOURCE } from './distribution'

// docs/research/data-sources.md §7.2: TDCC's query form, one security and one week per request.
// A session is a JSESSIONID cookie plus a one-time token that every answer replaces, so the
// requests of one session run one after another.

const PAGE = 'https://www.tdcc.com.tw/portal/zh/smWeb/qryStock'

/** No published limit; 30 requests at this pace met no pushback (data-sources §7.2). */
export const tdccQueryLimiter = createRateLimiter({
  limit: 1,
  windowMs: 3000,
  store: sharedLimiterStore('tickside:limiter:tdcc-query'),
})

function fail(message: string): never {
  throw new SourceError('schema', TDCC_SOURCE, message, { url: PAGE })
}

const compact = (date: string) => date.replaceAll('-', '')
const iso = (yyyymmdd: string) =>
  `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`

function hidden(html: string, name: string): string {
  const match = new RegExp(`name="${name}" value="([^"]*)"`).exec(html)
  return match?.[1] ?? fail(`no ${name} in the page`)
}

export interface TdccQueryPage {
  token: string
  /** The weeks TDCC lists (about a year), newest first: each week's last business day. */
  dates: string[]
}

export function parseQueryPage(html: string): TdccQueryPage {
  const select = /<select name="scaDate"[\s\S]*?<\/select>/.exec(html)?.[0] ?? fail('no week list')
  const dates = [...select.matchAll(/<option value="(\d{8})"/g)].map((m) => iso(m[1]!))
  if (dates.length === 0) fail('empty week list')
  return { token: hidden(html, 'SYNCHRONIZER_TOKEN'), dates }
}

const cellsOf = (row: string) =>
  [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]!.replace(/<[^>]+>/g, '').trim())

const count = (text: string | undefined, what: string) => {
  const n = Number((text ?? '').replaceAll(',', ''))
  return text && Number.isFinite(n) ? n : fail(`not a number for ${what}: ${text}`)
}

export interface TdccQueryResult {
  /** The token for the session's next request. */
  token: string
  /** `null` when TDCC answers 查無此資料: no such week, out of range, or a used token. */
  distribution: ShareholderDistribution | null
}

/** One answer of the form, checked to be for `code`. */
export function parseQueryResult(html: string, code: string): TdccQueryResult {
  const token = hidden(html, 'SYNCHRONIZER_TOKEN')
  const table = /<table class="table">[\s\S]*?<\/table>/.exec(html)?.[0] ?? fail('no result table')
  if (table.includes('查無此資料')) return { token, distribution: null }
  const shown = /證券代號：\s*([^\s<]+)/.exec(html)?.[1]
  if (shown !== code) fail(`answer is for ${shown}, asked ${code}`)
  const roc = /資料日期：\s*(\d{2,3})年(\d{2})月(\d{2})日/.exec(html)
  const date = (roc && rocToIso(`${roc[1]}${roc[2]}${roc[3]}`)) ?? fail('no data date')
  const levels: ShareholderDistribution['levels'] = []
  let total: string[] | undefined
  for (const row of table.match(/<tr>[\s\S]*?<\/tr>/g) ?? []) {
    const cells = cellsOf(row)
    if (cells.length !== 5) continue
    const [order, bracket, holders, shares, ratio] = cells
    // 合計 has a full-width space; 差異數調整 appears only in some weeks (§7.2).
    if (bracket?.replaceAll('　', '') === '合計') total = cells
    else if (/^\d+$/.test(order ?? '') && Number(order) <= 15) {
      levels.push({
        level: Number(order),
        holders: count(holders, `level ${order} holders`),
        shares: count(shares, `level ${order} shares`),
        ratio: Number((count(ratio, `level ${order} ratio`) / 100).toFixed(6)),
      })
    }
  }
  if (levels.length !== 15 || !total) fail(`expected 15 levels and a total, got ${levels.length}`)
  return {
    token,
    distribution: {
      date,
      levels,
      totalHolders: count(total[2], 'total holders'),
      totalShares: count(total[3], 'total shares'),
    },
  }
}

/** Browsers send the cookie themselves and ignore a `cookie` header; Node needs it set. */
const options = (
  signal: AbortSignal | undefined,
  { cookie, method, body }: { cookie?: string; method?: string; body?: string } = {},
) => ({
  source: TDCC_SOURCE,
  signal,
  limiter: tdccQueryLimiter,
  init: {
    method,
    body,
    credentials: 'include' as const,
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(body ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
    },
  },
})

export interface TdccQuerySession {
  /** The weeks TDCC lists in its form (about a year), newest first. */
  dates(signal?: AbortSignal): Promise<string[]>
  /**
   * The distribution of `code` (`2330`, `0050`) for TDCC's data date `date`, the last business
   * day of a week; `null` when TDCC has nothing for that day.
   */
  query(
    code: string,
    date: string,
    signal?: AbortSignal,
    /**
     * Called with the answering session's number (how many sessions this one has opened), as the
     * answer arrives and before another request can open a new session: an empty answer is
     * evidence about that session only. A session TDCC replaces on its side (a spent cookie,
     * renewed with the empty answer) keeps its number.
     */
    onAnswered?: (generation: number) => void,
  ): Promise<ShareholderDistribution | null>
  /** Start a new session with the next request, to confirm an empty answer is real. */
  reset(): void
}

/**
 * [推論] Servlet sessions commonly expire after 30 minutes idle, and an expired one answers
 * every query with 查無此資料 (verified by the reviewer, 2026-12-07); reopening well before that
 * also refreshes the list of weeks, which gains a week every Friday.
 */
const SESSION_MAX_AGE_MS = 10 * 60_000

interface SessionState {
  token: string
  dates: string[]
  cookie: string | undefined
  openedAt: number
  /** Answered with data, or with nothing right after opening: its empty answers are real. */
  proven: boolean
}

const sessionCookie = (headers: Headers) =>
  /JSESSIONID=[^;]+/.exec(headers.get('set-cookie') ?? '')?.[0]

/**
 * A TDCC query session. Browsers keep the cookie themselves (`credentials: 'include'`, which
 * needs the www.tdcc.com.tw host permission); in Node the cookie is carried by hand and
 * replaced whenever TDCC sets a new one.
 *
 * An empty answer for a week TDCC lists is asked again in a new session while the session has
 * not proven itself: the token may have been spent by another tab on TDCC's site. Once proven,
 * an empty answer is taken as it is, to keep a recently listed stock's empty weeks at one request
 * each; so a proven session that TDCC drops early (or whose token another tab spends) costs one
 * false empty week, and the cookie TDCC sets with that answer restores the next request
 * (verified by the reviewer, 2026-12-07).
 */
export function createTdccQuerySession({
  now = Date.now,
}: { now?: () => number } = {}): TdccQuerySession {
  let state: SessionState | undefined
  let queue: Promise<unknown> = Promise.resolve()
  let sessions = 0

  async function open(signal?: AbortSignal): Promise<SessionState> {
    state = undefined
    sessions++
    const { text, headers } = await requestPage(PAGE, options(signal))
    state = {
      ...parseQueryPage(text),
      cookie: sessionCookie(headers),
      openedAt: now(),
      proven: false,
    }
    return state
  }

  const current = (signal?: AbortSignal) =>
    state && now() - state.openedAt < SESSION_MAX_AGE_MS ? Promise.resolve(state) : open(signal)

  async function ask(session: SessionState, code: string, date: string, signal?: AbortSignal) {
    const body = new URLSearchParams({
      SYNCHRONIZER_TOKEN: session.token,
      SYNCHRONIZER_URI: '/portal/zh/smWeb/qryStock',
      method: 'submit',
      firDate: compact(session.dates[0]!),
      scaDate: compact(date),
      sqlMethod: 'StockNo',
      stockNo: code,
      stockName: '',
    })
    try {
      const { text, headers } = await requestPage(
        PAGE,
        options(signal, { cookie: session.cookie, method: 'POST', body: body.toString() }),
      )
      const result = parseQueryResult(text, code)
      session.token = result.token
      session.cookie = sessionCookie(headers) ?? session.cookie
      return result.distribution
    } catch (error) {
      // The token is spent whether or not the answer could be read.
      state = undefined
      throw error
    }
  }

  // One request at a time: each answer carries the next request's token.
  function serial<T>(task: () => Promise<T>): Promise<T> {
    const run = queue.then(task)
    queue = run.catch(() => undefined)
    return run
  }

  return {
    dates: (signal) => serial(async () => (await current(signal)).dates),
    reset: () => {
      state = undefined
    },
    query: (code, date, signal, onAnswered) =>
      serial(async () => {
        const reused = state !== undefined && now() - state.openedAt < SESSION_MAX_AGE_MS
        let session = await current(signal)
        let answer = await ask(session, code, date, signal)
        let opened = !reused
        if (!answer && reused && !session.proven && session.dates.includes(date)) {
          session = await open(signal)
          answer = await ask(session, code, date, signal)
          opened = true
        }
        // Data proves the session; so does an empty answer from a session just opened for it.
        if (answer || opened) session.proven = true
        onAnswered?.(sessions)
        // An answer for another week is not this week's.
        return answer?.date === date ? answer : null
      }),
  }
}
