import type { TradingFlags } from '@tickside/core/compute/trading-flags'
import { isIndex, venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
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
  /** The single tag a watchlist row has room for: a disposition outranks attention. */
  primary: FlagTag
  lines: FlagLine[]
  /** Hover text: every line's summary and reasons. */
  hint: string
}

const TAGS: Record<FlagKind, FlagTag> = {
  disposition: { kind: 'disposition', text: '處置' },
  upcoming: { kind: 'upcoming', text: '將處置' },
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

/** What not having the lists means, for the markets `unknownMarkets` returned. */
export function unknownNote(markets: readonly NoticeMarket[]): string | null {
  if (markets.length === 0) return null
  const from = markets.map((market) => EXCHANGE[market]).join('與')
  const which = markets.length === 2 ? '上市櫃' : markets[0] === 'tse' ? '上市' : '上櫃'
  return `沒有取得${from}的注意、處置名單：${which}股票沒有標示，不代表沒有被注意或處置`
}
