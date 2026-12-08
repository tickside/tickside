import type { CandlePeriod } from '@tickside/core/domain/candle'

import type { Zone } from './layout'
import { PERIODS, periodOf } from './periods'

/** What the detail page's shortcuts need to know (ADR 0017). */
export interface DetailKeyState {
  /** Tab ids of the two rows, in display order. */
  upper: readonly string[]
  lower: readonly string[]
  upperTab: string
  /** The upper tab's sub-tabs (empty or one: no sub-tab row). */
  subs: readonly string[]
  sub?: string
  /** The technical chart's stored period (`ui.chartPeriod`). */
  period: string | null
  expanded: Zone | null
  fullscreen: boolean
}

/** What a key changes; absent fields stay as they are. */
export interface DetailKeyAction {
  upperTab?: string
  lowerTab?: string
  sub?: string
  period?: CandlePeriod
  expanded?: Zone | null
  fullscreen?: boolean
}

type Key = Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey' | 'metaKey' | 'ctrlKey' | 'altKey'>

const step = <T>(list: readonly T[], current: T | undefined, by: 1 | -1): T | undefined => {
  if (list.length === 0) return undefined
  const index = current === undefined ? -1 : list.indexOf(current)
  return list[(index + by + list.length) % list.length]
}

/**
 * The detail page's keys, as a pure decision (the caller applies it and prevents the default):
 *
 * - `1`–`9` pick the n-th tab of the upper row, `Shift+1`–`9` of the lower row (by `code`, so the
 *   layout and the shifted symbol do not matter). Picking a tab of a hidden row leaves full screen
 *   and the other zone's expansion first.
 * - `[` / `]` step the upper zone's sub-tabs, or the technical chart's periods.
 * - `Z` / `Shift+Z` expand or restore the upper / lower zone (not in full screen).
 * - `Esc` leaves full screen, else restores an expanded zone; otherwise it is not ours (back).
 *
 * Nothing is taken while Meta, Ctrl or Alt is held: ⌘[ and ⌘] are back and forward.
 */
export function detailKeyAction(event: Key, state: DetailKeyState): DetailKeyAction | null {
  if (event.metaKey || event.ctrlKey || event.altKey) return null

  if (event.key === 'Escape') {
    if (state.fullscreen) return { fullscreen: false }
    if (state.expanded) return { expanded: null }
    return null
  }

  const digit = /^Digit([1-9])$/.exec(event.code)
  if (digit) {
    const zone: Zone = event.shiftKey ? 'lower' : 'upper'
    const tab = (zone === 'lower' ? state.lower : state.upper)[Number(digit[1]) - 1]
    if (!tab) return null
    const action: DetailKeyAction = zone === 'lower' ? { lowerTab: tab } : { upperTab: tab }
    if (state.fullscreen) action.fullscreen = false
    if (state.expanded && state.expanded !== zone) action.expanded = null
    return action
  }

  if ((event.code === 'BracketLeft' || event.code === 'BracketRight') && !event.shiftKey) {
    // The upper zone is hidden while the lower one is expanded.
    if (state.expanded === 'lower') return null
    const by = event.code === 'BracketRight' ? 1 : -1
    if (state.upperTab === 'technical') {
      const periods = PERIODS.map((p) => p.period)
      const period = step(periods, periodOf(state.period), by)
      return period ? { period } : null
    }
    if (state.subs.length < 2) return null
    const sub = step(state.subs, state.sub, by)
    return sub ? { sub } : null
  }

  if (event.code === 'KeyZ' && !state.fullscreen) {
    const zone: Zone = event.shiftKey ? 'lower' : 'upper'
    return { expanded: state.expanded === zone ? null : zone }
  }

  return null
}
