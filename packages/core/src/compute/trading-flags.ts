import type { InstrumentId } from '../domain/instrument'
import type { HolidayCalendar } from '../domain/market'
import { nextTaiwanTradingDate } from '../domain/publication'
import type { AttentionNotice, AttentionWarning, Disposition } from '../domain/trading-notices'

export interface DispositionFlag extends Disposition {
  /** `active`: `date` is within the period; `upcoming`: announced, starting on `from`. */
  state: 'active' | 'upcoming'
}

/** What a security is flagged with on one date. */
export interface TradingFlags {
  /**
   * Announcements shown on the date, newest first: those of the date itself and of the trading
   * day before (tickside's convention, not an exchange rule: data-sources §14). Empty when none.
   */
  attention: AttentionNotice[]
  /** The disposition in force, else the next one announced; `null` when neither. */
  disposition: DispositionFlag | null
  /**
   * On the 注意累計 list: one more attention announcement brings a disposition. Shown, like an
   * attention announcement, on the listed day and the trading day after; `null` otherwise.
   */
  warning: AttentionWarning | null
}

/**
 * The flags in force on `date` (`YYYY-MM-DD`, Taipei) for every security that has one. Lists
 * cover whatever range was fetched: announcements outside their period on `date` are ignored, so
 * a wider fetch is harmless.
 */
export function tradingFlagsOn(
  notices: {
    attention: readonly AttentionNotice[]
    dispositions: readonly Disposition[]
    warnings?: readonly AttentionWarning[]
  },
  date: string,
  holidays?: HolidayCalendar,
): Map<InstrumentId, TradingFlags> {
  const flags = new Map<InstrumentId, TradingFlags>()
  const entry = (id: InstrumentId) => {
    let flag = flags.get(id)
    if (!flag) flags.set(id, (flag = { attention: [], disposition: null, warning: null }))
    return flag
  }

  for (const notice of notices.attention) {
    const until = nextTaiwanTradingDate(notice.announced, holidays)
    if (notice.announced <= date && date <= until) entry(notice.id).attention.push(notice)
  }
  for (const flag of flags.values()) {
    flag.attention.sort((a, b) => b.announced.localeCompare(a.announced))
  }

  for (const warning of notices.warnings ?? []) {
    const until = nextTaiwanTradingDate(warning.listed, holidays)
    if (warning.listed <= date && date <= until) {
      const flag = entry(warning.id)
      if (!flag.warning || warning.listed > flag.warning.listed) flag.warning = warning
    }
  }

  for (const disposition of notices.dispositions) {
    if (date > disposition.to) continue
    const state = date >= disposition.from ? 'active' : 'upcoming'
    const flag = entry(disposition.id)
    const current = flag.disposition
    if (!current || outranks({ ...disposition, state }, current)) {
      flag.disposition = { ...disposition, state }
    }
  }
  return flags
}

/** Active beats upcoming; among active the latest announced; among upcoming the earliest start. */
function outranks(a: DispositionFlag, b: DispositionFlag): boolean {
  if (a.state !== b.state) return a.state === 'active'
  return a.state === 'active' ? a.announced > b.announced : a.from < b.from
}
