import type { FuturesInstitutional, FuturesPosition, PutCallRatio } from '../../../domain/chips'
import { taipeiDate } from '../../../domain/market'
import type { OptionSeries, OptionsDaily, OptionsInstitutional } from '../../../domain/options'
import { SourceError } from '../../http/errors'
import { requestBytes } from '../../http/request'
import { TAIFEX_SOURCE, TAIFEX_WWW, taifexWwwLimiter } from './client'

// docs/research/chips-frontier.md §3.1. POST forms on www.taifex.com.tw that answer with Big5 CSV
// (labelled text/html). A bad date or range still answers 200, with a small UTF-8 HTML page whose
// alert() names the problem. Institutional data covers a rolling three years.

/** Earliest the institutional downloads serve: three years back, enforced by the server. */
export const INSTITUTIONAL_HISTORY_YEARS = 3

const GROUPS: Record<string, 'foreign' | 'trust' | 'dealer'> = {
  外資及陸資: 'foreign',
  投信: 'trust',
  自營商: 'dealer',
}

function fail(message: string): never {
  throw new SourceError('schema', TAIFEX_SOURCE, message)
}

/** `2026-12-04` → `2026/12/04`, the form's date format. */
const formDate = (date: string) => date.replaceAll('-', '/')
const isoDate = (text: string) => {
  const date = text.trim().replaceAll('/', '-')
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : fail(`unexpected date ${text}`)
}
const yyyymmdd = (text: string) => {
  const t = text.trim()
  return /^\d{8}$/.test(t)
    ? `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`
    : fail(`bad date ${t}`)
}
const number = (text: string | undefined, field: string) => {
  const t = (text ?? '').trim()
  const n = Number(t)
  return t !== '' && Number.isFinite(n) ? n : fail(`${field} is not a number: ${text}`)
}

/** Decodes a download, or throws with the alert() text when TAIFEX answered with an error page. */
export function decodeDownload(bytes: Uint8Array): string {
  const head = new TextDecoder('utf-8').decode(bytes.subarray(0, 64)).trimStart()
  if (head.startsWith('<')) {
    const html = new TextDecoder('utf-8').decode(bytes)
    const alert = /alert\(["']([^"']*)["']\)/.exec(html)?.[1]
    throw new SourceError('upstream', TAIFEX_SOURCE, `download refused: ${alert ?? 'HTML page'}`)
  }
  return new TextDecoder('big5').decode(bytes)
}

/** Rows of trimmed cells after the header, which must match `expected` (its first columns). */
export function parseCsv(text: string, expected: readonly string[]): string[][] {
  const [header, ...lines] = text.split(/\r?\n/)
  const columns = (header ?? '').split(',').map((cell) => cell.trim())
  expected.forEach((name, i) => {
    if (columns[i] !== name) fail(`column ${i} is ${columns[i]}, expected ${name}`)
  })
  return lines
    .filter((line) => line.trim() !== '')
    .map((line) => line.split(',').map((c) => c.trim()))
}

const DAY_MS = 86_400_000
const shiftDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)
const previousWeekday = (date: string) => {
  let day = shiftDays(date, -1)
  while ([0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay())) day = shiftDays(day, -1)
  return day
}

/** How far back from today a refused end is stepped: Lunar New Year closes for about nine days. */
const LATEST_LOOKBACK_DAYS = 14

/**
 * A download from `from` to `to`, or to the newest day TAIFEX has posted when `to` is later. The
 * institutional downloads refuse an end after their newest posted day with 日期時間錯誤 (verified
 * 2026-12-08 10:16: an end of 12/08, before that day's figures, was refused and 12/07 answered;
 * data-sources §12), the same alert as a start past their three years. So only a recent end is
 * stepped back, a weekday at a time, at most {@link LATEST_LOOKBACK_DAYS} days before today and
 * never before `from`; one more request per step.
 */
async function downloadUpToLatest(
  path: string,
  form: (from: string, to: string) => Record<string, string>,
  from: string,
  to: string,
  signal?: AbortSignal,
  now: Date = new Date(),
) {
  const floor = shiftDays(taipeiDate(now), -LATEST_LOOKBACK_DAYS)
  for (let end = to; ; end = previousWeekday(end)) {
    try {
      return await download(path, form(from, end), signal)
    } catch (error) {
      const refused = error instanceof SourceError && error.message.includes('日期時間錯誤')
      const next = previousWeekday(end)
      if (!refused || next < floor || next < from) throw error
    }
  }
}

async function download(path: string, form: Record<string, string>, signal?: AbortSignal) {
  const bytes = await requestBytes(`${TAIFEX_WWW}/${path}`, {
    source: TAIFEX_SOURCE,
    signal,
    limiter: taifexWwwLimiter,
    timeoutMs: 30_000,
    init: {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form).toString(),
    },
  })
  return decodeDownload(bytes)
}

const POSITION_COLUMNS = [
  '多方交易口數',
  '多方交易契約金額(千元)',
  '空方交易口數',
  '空方交易契約金額(千元)',
  '多空交易口數淨額',
  '多空交易契約金額淨額(千元)',
  '多方未平倉口數',
  '多方未平倉契約金額(千元)',
  '空方未平倉口數',
  '空方未平倉契約金額(千元)',
  '多空未平倉口數淨額',
  '多空未平倉契約金額淨額(千元)',
] as const

/** The 12 position columns starting at `at`; long/short are buyers/sellers for options. */
function position(row: string[], at: number): FuturesPosition {
  const n = (i: number) => number(row[at + i], POSITION_COLUMNS[i] ?? String(i))
  return {
    tradedNet: n(4),
    openLong: n(6),
    openShort: n(8),
    openNet: n(10),
    openNetValue: n(11) * 1000,
  }
}

const unpublished = (positions: FuturesPosition[]) =>
  positions.every((p) => p.openLong === 0 && p.openShort === 0)

/**
 * Institutional futures positions per day, oldest first. TAIFEX posts the day's trading before
 * its open interest (verified 2026-12-07: open interest all zero until about 14:45), so a day whose
 * three groups all show no open interest is treated as not yet published and left out.
 */
export function normalizeFuturesInstitutionalCsv(text: string): FuturesInstitutional[] {
  const rows = parseCsv(text, ['日期', '商品名稱', '身份別', ...POSITION_COLUMNS])
  const days = new Map<string, Partial<FuturesInstitutional>>()
  for (const row of rows) {
    const group = GROUPS[row[2] ?? '']
    if (!group) continue
    const date = isoDate(row[0] ?? '')
    const entry = days.get(date) ?? { date, contract: row[1] ?? '' }
    entry[group] = position(row, 3)
    days.set(date, entry)
  }
  return [...days.values()]
    .flatMap(({ date, contract, foreign, trust, dealer }) =>
      date && contract && foreign && trust && dealer
        ? [{ date, contract, foreign, trust, dealer }]
        : [],
    )
    .filter((day) => !unpublished([day.foreign, day.trust, day.dealer]))
    .toSorted((a, b) => a.date.localeCompare(b.date))
}

const OPTION_POSITION_COLUMNS = [
  '買方交易口數',
  '買方交易契約金額(千元)',
  '賣方交易口數',
  '賣方交易契約金額(千元)',
  '交易口數買賣淨額',
  '交易契約金額買賣淨額(千元)',
  '買方未平倉口數',
  '買方未平倉契約金額(千元)',
  '賣方未平倉口數',
  '賣方未平倉契約金額(千元)',
  '未平倉口數買賣淨額',
  '未平倉契約金額買賣淨額(千元)',
] as const

/** Institutional TXO positions per day with calls and puts apart, oldest first. */
export function normalizeOptionsInstitutionalCsv(text: string): OptionsInstitutional[] {
  const rows = parseCsv(text, [
    '日期',
    '商品名稱',
    '買賣權別',
    '身份別',
    ...OPTION_POSITION_COLUMNS,
  ])
  const days = new Map<
    string,
    { call: Partial<OptionsInstitutional['call']>; put: Partial<OptionsInstitutional['put']> }
  >()
  for (const row of rows) {
    const group = GROUPS[row[3] ?? '']
    const right = row[2] === 'CALL' ? 'call' : row[2] === 'PUT' ? 'put' : undefined
    if (!group || !right) continue
    const date = isoDate(row[0] ?? '')
    const entry = days.get(date) ?? { call: {}, put: {} }
    entry[right][group] = position(row, 4)
    days.set(date, entry)
  }
  const result: OptionsInstitutional[] = []
  for (const [date, { call, put }] of days) {
    if (!call.foreign || !call.trust || !call.dealer || !put.foreign || !put.trust || !put.dealer) {
      continue
    }
    const all = [call.foreign, call.trust, call.dealer, put.foreign, put.trust, put.dealer]
    if (unpublished(all)) continue
    result.push({
      date,
      call: { foreign: call.foreign, trust: call.trust, dealer: call.dealer },
      put: { foreign: put.foreign, trust: put.trust, dealer: put.dealer },
    })
  }
  return result.toSorted((a, b) => a.date.localeCompare(b.date))
}

const OPTIONS_DAILY_COLUMNS = [
  '交易日期',
  '契約',
  '到期月份(週別)',
  '履約價',
  '買賣權',
  '開盤價',
  '最高價',
  '最低價',
  '收盤價',
  '成交量',
  '結算價',
  '未沖銷契約數',
] as const

/**
 * One day's TXO series from the regular session. Open interest exists only on regular-session rows
 * (after-hours rows show `-`); series without open interest are left out.
 */
export function normalizeOptionsDailyCsv(text: string): OptionsDaily | null {
  const rows = parseCsv(text, OPTIONS_DAILY_COLUMNS)
  const series: OptionSeries[] = []
  let date: string | null = null
  for (const row of rows) {
    if (row[1] !== 'TXO' || row[17] !== '一般') continue
    const oi = row[11] ?? '-'
    if (oi === '-' || oi === '') continue
    date ??= isoDate(row[0] ?? '')
    const right = row[4] === '買權' ? 'call' : row[4] === '賣權' ? 'put' : fail(`right ${row[4]}`)
    const settlement = row[10] === '-' || row[10] === '' ? null : number(row[10], '結算價')
    series.push({
      expiry: row[2] ?? '',
      expiryDate: yyyymmdd(row[20] ?? ''),
      strike: number(row[3], '履約價'),
      right,
      openInterest: number(oi, '未沖銷契約數'),
      volume: number(row[9], '成交量'),
      settlement,
    })
  }
  // Like the institutional files, open interest may be posted after the trading figures: a day
  // whose regular-session open interest is all zero is not out yet.
  if (date === null || series.every((s) => s.openInterest === 0)) return null
  return { date, series }
}

const PUT_CALL_COLUMNS = [
  '日期',
  '賣權成交量',
  '買權成交量',
  '買賣權成交量比率%',
  '賣權未平倉量',
  '買權未平倉量',
  '買賣權未平倉量比率%',
]

const ratio = (text: string | undefined, field: string) =>
  Number((number(text, field) / 100).toFixed(6))

/** TXO put/call ratios per day (dlPcRatioDown), oldest first. TAIFEX lists them newest first. */
export function normalizePutCallCsv(text: string): PutCallRatio[] {
  return parseCsv(text, PUT_CALL_COLUMNS)
    .map((row) => ({
      date: isoDate(row[0] ?? ''),
      putVolume: number(row[1], '賣權成交量'),
      callVolume: number(row[2], '買權成交量'),
      volumeRatio: ratio(row[3], '成交量比率'),
      putOpenInterest: number(row[4], '賣權未平倉量'),
      callOpenInterest: number(row[5], '買權未平倉量'),
      openInterestRatio: ratio(row[6], '未平倉量比率'),
    }))
    .toSorted((a, b) => a.date.localeCompare(b.date))
}

/** The longest span dlPcRatioDown answers, both ends included. */
export const PUT_CALL_SPAN_DAYS = 30

/** TXO's first trading day; dlPcRatioDown has it (data-sources §12, verified 2026-12-07). */
export const PUT_CALL_HISTORY_FROM = '2001-12-24'

/**
 * TXO put/call ratios between two dates (`YYYY-MM-DD`), oldest first. TAIFEX refuses spans over
 * 30 days (its error page: 查詢區間不可超過30日), so callers ask {@link PUT_CALL_SPAN_DAYS} at a time.
 */
export async function fetchTaifexPutCallHistory(
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<PutCallRatio[]> {
  const text = await download(
    'dlPcRatioDown',
    { down_type: '', queryStartDate: formDate(from), queryEndDate: formDate(to) },
    signal,
  )
  return normalizePutCallCsv(text)
}

/** TAIFEX futures codes on the download form. */
export type FuturesCommodity = 'TXF' | 'MXF' | 'TMF'

/**
 * Institutional positions in one futures contract between two dates (`YYYY-MM-DD`), oldest
 * first; an end after TAIFEX's newest posted day reads as that day (`downloadUpToLatest`).
 */
export async function fetchTaifexFuturesInstitutionalHistory(
  commodity: FuturesCommodity,
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<FuturesInstitutional[]> {
  const text = await downloadUpToLatest(
    'futContractsDateDown',
    (start, end) => ({
      queryStartDate: formDate(start),
      queryEndDate: formDate(end),
      commodityId: commodity,
    }),
    from,
    to,
    signal,
  )
  return normalizeFuturesInstitutionalCsv(text)
}

/** Institutional TXO positions, calls and puts apart, between two dates, oldest first. */
export async function fetchTaifexOptionsInstitutionalHistory(
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<OptionsInstitutional[]> {
  const text = await downloadUpToLatest(
    'callsAndPutsDateDown',
    (start, end) => ({
      queryStartDate: formDate(start),
      queryEndDate: formDate(end),
      commodityId: 'TXO',
    }),
    from,
    to,
    signal,
  )
  return normalizeOptionsInstitutionalCsv(text)
}

/** Every TXO series for one trading day (about 600 KB); `null` when the day has none yet. */
export async function fetchTaifexOptionsDaily(
  date: string,
  signal?: AbortSignal,
): Promise<OptionsDaily | null> {
  const text = await download(
    'optDataDown',
    {
      down_type: '1',
      commodity_id: 'TXO',
      queryStartDate: formDate(date),
      queryEndDate: formDate(date),
    },
    signal,
  )
  return normalizeOptionsDailyCsv(text)
}
