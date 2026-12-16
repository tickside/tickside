import type { TradingFlags } from '@tickside/core/compute/trading-flags'
import {
  isIndex,
  parseInstrumentId,
  venueOf,
  type InstrumentId,
} from '@tickside/core/domain/instrument'
import type { HolidayCalendar } from '@tickside/core/domain/market'
import { nextTaiwanTradingDate } from '@tickside/core/domain/publication'
import type { FlagKind, FlagTagData as FlagTag } from '@/ui/flag-tag'

// How 注意 and 處置 read (DESIGN.md「注意股、處置股」): the watchlist row's tag, the detail
// header's tags and the details they open share these words.

/** `M/D` of a `YYYY-MM-DD` date. */
const shortDate = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`

/** The exchange whose lists a security is on (`venueOf`). */
export type NoticeMarket = 'tse' | 'otc'

export interface FlagLine {
  tag: FlagTag
  /** The facts on one line: measure, period, matching interval; or the attention period. */
  summary: string
  /** The exchange's own words, one clause per line. */
  reasons: string[]
}

export interface FlagsView {
  /** Header tags, disposition first. */
  tags: FlagTag[]
  /**
   * The single tag a row has room for: a disposition (in force, then announced) outranks the
   * 注意累計 warning, which outranks attention.
   */
  primary: FlagTag
  lines: FlagLine[]
  /** Hover text: every line's summary and reasons. */
  hint: string
}

const TAGS: Record<FlagKind, FlagTag> = {
  disposition: { kind: 'disposition', text: '處置' },
  upcoming: { kind: 'upcoming', text: '將處置' },
  warning: { kind: 'warning', text: '注意累計' },
  attention: { kind: 'attention', text: '注意' },
}

const reasonLines = (reason: string) => reason.split('\n').filter((line) => line.trim() !== '')

/**
 * The flags of one security as shown, or `null` when it has none. `holidays` places the end of
 * each attention period (the trading day after the announcement).
 */
export function flagsView(
  flags: TradingFlags | undefined,
  holidays?: HolidayCalendar,
): FlagsView | null {
  if (!flags) return null
  const lines: FlagLine[] = []

  const disposition = flags.disposition
  if (disposition) {
    const tag = TAGS[disposition.state === 'active' ? 'disposition' : 'upcoming']
    const period =
      disposition.state === 'active'
        ? `${shortDate(disposition.from)}–${shortDate(disposition.to)}`
        : `${shortDate(disposition.from)} 起至 ${shortDate(disposition.to)}`
    const match =
      disposition.matchEveryMinutes === null
        ? null
        : `約每 ${disposition.matchEveryMinutes} 分鐘撮合一次`
    lines.push({
      tag,
      summary: [disposition.measure, period, match].filter(Boolean).join('，'),
      // The exchanges word it tersely (「連續三次」): say what the words are.
      reasons: reasonLines(disposition.reason).map((line, i) => (i === 0 ? `原因：${line}` : line)),
    })
  }

  // 注意累計: one more attention announcement on the next trading day brings a disposition. Said
  // as what happens on which day; the exchange's count and the caveat follow.
  const warning = flags.warning
  if (warning) {
    const next = nextTaiwanTradingDate(warning.listed, holidays)
    lines.push({
      tag: TAGS.warning,
      summary: `${shortDate(warning.listed)} 公告，${shortDate(next)} 再被公布注意就會處置`,
      reasons: [`累計：${warning.situation}`, '實際是否處置，以交易所的公告為準'],
    })
  }

  for (const notice of flags.attention) {
    const until = nextTaiwanTradingDate(notice.announced, holidays)
    lines.push({
      tag: TAGS.attention,
      summary: `${shortDate(notice.announced)} 公告，注意到 ${shortDate(until)}`,
      reasons: reasonLines(notice.reason),
    })
  }

  if (lines.length === 0) return null
  const tags = [...new Map(lines.map((line) => [line.tag.kind, line.tag])).values()]
  return {
    tags,
    primary: tags[0]!,
    lines,
    hint: lines
      .map((line) => [`${line.tag.text}：${line.summary}`, ...line.reasons].join('\n'))
      .join('\n'),
  }
}

// CJK, full-width forms and the like take a full em at 11 px; digits and Latin about 7 px.
const WIDE = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/

/**
 * About how many px `lead` (a code, or a tile's short name) and a tag reading `tag` take side by
 * side at 11 px, `gap` apart (the tag's padding and frame are 10 px). Rough on purpose: a narrow
 * cell checks it against a container width and, short of it, lets the tag give way rather than
 * cut it or the lead mid-glyph (DESIGN.md「注意股、處置股」).
 */
export function leadAndTagWidth(lead: string, tag: string, gap = 4): number {
  return glyphWidth(lead) + gap + glyphWidth(tag) + 10
}

/** About how many px `text` takes at 11 px. */
export function glyphWidth(text: string): number {
  let sum = 0
  for (const char of text) sum += WIDE.test(char) ? 11 : 7
  return sum
}

/** The container widths (px) a tag is checked at: 4rem to 9rem in half rems. */
export const TAG_ROOMS = [64, 72, 80, 88, 96, 104, 112, 120, 128, 136, 144] as const
export type TagRoom = (typeof TAG_ROOMS)[number]

/** The narrowest of `TAG_ROOMS` that fits `px` (the widest when none does). */
export const tagRoomFor = (px: number): TagRoom => TAG_ROOMS.find((room) => room >= px) ?? 144

const EXCHANGE: Record<NoticeMarket, string> = { tse: '證交所', otc: '櫃買中心' }

/** 證交所 or 櫃買中心: who announced the flags of a Taiwan security. */
export const exchangeOf = (id: InstrumentId) => EXCHANGE[venueOf(id) === 'otc' ? 'otc' : 'tse']

/**
 * The markets of `ids` whose lists did not arrive, in a fixed order. A failed request as a whole
 * (`failedAll`) leaves both unknown. Only securities count: indices carry no flags.
 */
export function unknownMarkets(
  ids: readonly InstrumentId[],
  unavailable: readonly NoticeMarket[],
  failedAll: boolean,
): NoticeMarket[] {
  const missing = new Set<NoticeMarket>(failedAll ? ['tse', 'otc'] : unavailable)
  const shown = new Set(ids.filter((id) => !isIndex(id)).map(venueOf))
  return (['tse', 'otc'] as const).filter((market) => missing.has(market) && shown.has(market))
}

/**
 * What not having the lists means, for the markets `unknownMarkets` returned: whole markets, then
 * markets whose 注意累計 list alone failed (their attention and dispositions still show).
 */
export function unknownNote(
  markets: readonly NoticeMarket[],
  warningMarkets: readonly NoticeMarket[] = [],
): string | null {
  const parts: string[] = []
  if (markets.length > 0) {
    parts.push(
      `沒有取得${exchanges(markets)}的注意、處置名單：${securities(markets)}股票沒有標示，不代表沒有被注意或處置`,
    )
  }
  const warningsOnly = warningMarkets.filter((market) => !markets.includes(market))
  if (warningsOnly.length > 0) {
    parts.push(
      `沒有取得${exchanges(warningsOnly)}的注意累計名單：${securities(warningsOnly)}股票沒有標示注意累計，不代表不在名單上`,
    )
  }
  return parts.length > 0 ? parts.join('。') : null
}

/** Notes about the lists, each a sentence; `null` when none applies. */
export const joinNotes = (...notes: (string | null)[]) =>
  notes.filter((note) => note !== null).join('。') || null

const LIST_NAMES: Record<string, string> = {
  'announcement/notice': '注意',
  'announcement/punish': '處置',
  'announcement/notetrans': '注意累計',
  'bulletin/attention': '注意',
  'bulletin/disposal': '處置',
  tpex_trading_warning_note: '注意累計',
}

/**
 * What unread rows of the lists mean for `ids` (ADR 0022): the rest of each list shows, so only
 * the securities a row was about are in doubt, or, for a row whose code did not read, the
 * securities of its market.
 */
export function unreadNote(
  ids: readonly InstrumentId[],
  unread: readonly { market: NoticeMarket; list: string; id?: InstrumentId }[],
): string | null {
  const shown = new Set(ids.filter((id) => !isIndex(id)))
  const markets = new Set([...shown].map(venueOf))
  const parts: string[] = []
  const about = unread.filter((row) => row.id !== undefined && shown.has(row.id))
  if (about.length > 0) {
    const codes = [...new Set(about.map((row) => parseInstrumentId(row.id!).code))]
    const lists = [...new Set(about.map((row) => LIST_NAMES[row.list] ?? '注意、處置'))]
    parts.push(
      `${codes.join('、')} 在${exchanges([...new Set(about.map((row) => row.market))])}的${lists.join('、')}名單有一列讀不懂：${codes.length > 1 ? '這幾檔' : '這檔'}的標示可能不完整`,
    )
  }
  const loose = unread.filter((row) => row.id === undefined && markets.has(row.market))
  const looseMarkets = (['tse', 'otc'] as const).filter((market) =>
    loose.some((row) => row.market === market),
  )
  if (looseMarkets.length > 0) {
    parts.push(
      `${exchanges(looseMarkets)}的注意、處置名單有 ${loose.length} 列讀不懂：部分${securities(looseMarkets)}股票的標示可能不完整`,
    )
  }
  return parts.length > 0 ? parts.join('。') : null
}

const exchanges = (markets: readonly NoticeMarket[]) =>
  markets.map((market) => EXCHANGE[market]).join('與')
const securities = (markets: readonly NoticeMarket[]) =>
  markets.length === 2 ? '上市櫃' : markets[0] === 'tse' ? '上市' : '上櫃'
