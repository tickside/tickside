import { sessionByChange } from '../compute/session-by-change'
import { fetchCmoneyGroups, type CmoneyGroup } from '../data/sources/cmoney/groups'
import { fetchYahooCandles } from '../data/sources/yahoo/chart'
import type { DirectoryEntry } from '../domain/directory'
import { TAIEX, venueOf, type InstrumentId } from '../domain/instrument'

export interface DatedCmoneyGroups {
  groups: CmoneyGroup[]
  /**
   * The session the index changes describe: CMoney publishes none, and shows the previous
   * session's until some time after the close (data-sources §18). Found by matching the TAIEX
   * move the figures imply with TAIEX's daily bars; `null` when that fails (the bars did not
   * load, or no session matches).
   */
  date: string | null
}

/** The TAIEX change most groups imply; `null` when none, or when they disagree. */
function impliedMarketChange(groups: readonly CmoneyGroup[]): number | null {
  const changes = groups.flatMap((g) => (g.marketChange === null ? [] : [g.marketChange]))
  if (changes.length === 0) return null
  const sorted = changes.toSorted((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length / 2)]!
  const agreeing = changes.filter((c) => Math.abs(c - median) <= 0.0001).length
  return agreeing >= changes.length * 0.9 ? median : null
}

/**
 * CMoney's groups (one page) dated by TAIEX's daily bars (one Yahoo request, in parallel). The
 * groups come through when the bars fail; only `date` is then unknown.
 */
export async function fetchDatedCmoneyGroups(signal?: AbortSignal): Promise<DatedCmoneyGroups> {
  const [groups, candles] = await Promise.all([
    fetchCmoneyGroups(signal),
    fetchYahooCandles([TAIEX], 'd', signal).then(
      (bars) => bars[TAIEX] ?? [],
      () => [],
    ),
  ])
  const change = impliedMarketChange(groups)
  return { groups, date: change === null ? null : sessionByChange(candles, change) }
}

/**
 * CMoney's member codes as listed and OTC ids, through the securities directory: CMoney's codes
 * carry no market. Codes the directory does not know (delisted, emerging-market) are returned
 * apart.
 */
export function cmoneyMemberIds(
  codes: readonly string[],
  directory: readonly DirectoryEntry[],
): { ids: InstrumentId[]; unknown: string[] } {
  const byCode = new Map<string, InstrumentId>()
  for (const entry of directory) {
    const venue = venueOf(entry.id)
    if (venue === 'tse' || venue === 'otc') byCode.set(entry.code, entry.id)
  }
  const ids: InstrumentId[] = []
  const unknown: string[] = []
  for (const code of codes) {
    const id = byCode.get(code)
    if (id) ids.push(id)
    else unknown.push(code)
  }
  return { ids, unknown }
}
