import { TAIEX, TPEX_INDEX, TX_NEAR, type InstrumentId } from '@tickside/core/domain/instrument'
import { change, changeRatio, type Quote } from '@tickside/core/domain/quote'
import type { Badge } from '@/platform/background-apis'
import { formatPercent, formatPriceOf } from '@/ui/format'

/** Instruments the badge and its tooltip describe. */
export const BADGE_IDS: readonly InstrumentId[] = [TAIEX, TPEX_INDEX, TX_NEAR]

const LABELS: Record<string, string> = {
  [TAIEX]: '加權',
  [TPEX_INDEX]: '櫃買',
  [TX_NEAR]: '台指期',
}

/**
 * The light-theme `--up` / `--down` / `--flat` tokens as hex (main.css): the badge API takes CSS
 * colours but cannot resolve tokens or oklch. Keep in sync with DESIGN.md.
 */
const RED = '#d01d21'
const GREEN = '#0a7e3a'
const GREY = '#696969'

/** TAIEX change in at most four characters, e.g. `-2.6`, `+0.4`, `+12`. */
export function badgeText(ratio: number): string {
  const percent = ratio * 100
  const sign = percent > 0 ? '+' : percent < 0 ? '-' : ''
  const magnitude = Math.abs(percent)
  return `${sign}${magnitude >= 10 ? magnitude.toFixed(0) : magnitude.toFixed(1)}`
}

export function buildBadge(
  quotes: Partial<Record<InstrumentId, Quote>>,
  trend: 'red-up' | 'green-up',
): Badge | null {
  const taiex = quotes[TAIEX]
  const ratio = taiex ? changeRatio(taiex) : null
  if (!taiex || ratio === null) return null
  const [up, down] = trend === 'red-up' ? [RED, GREEN] : [GREEN, RED]
  const lines = BADGE_IDS.flatMap((id) => {
    const quote = quotes[id]
    if (!quote) return []
    return [`${LABELS[id]} ${formatPriceOf(id, quote.price)} ${formatPercent(changeRatio(quote))}`]
  })
  const move = change(taiex) ?? 0
  return {
    text: badgeText(ratio),
    color: move > 0 ? up : move < 0 ? down : GREY,
    title: ['tickside', ...lines].join('\n'),
  }
}

/**
 * What the toolbar shows: `blank` (work mode with its badge option) shows no number, no colour
 * and no quotes in the tooltip. The real badge is still kept in the background state, to come
 * back when it ends.
 */
export function displayedBadge(badge: Badge, blank: boolean): Badge {
  return blank ? { text: '', color: GREY, title: 'tickside' } : badge
}
