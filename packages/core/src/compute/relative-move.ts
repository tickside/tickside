import type { Candle } from '../domain/candle'
import type { InstrumentId } from '../domain/instrument'
import { zonedClock } from '../domain/market'
import type { PriceAdjustment } from '../domain/market-day'

/**
 * A stock's move with the part it usually shares with its market and its sector taken out
 * (ADR 0026): on a day everything falls 2%, falling 2% is not news and rising 1% is.
 *
 * The shares come from a regression of 60 days on the market index and on the median of the
 * sector's most traded other stocks. Others, because a sector index holds the stock itself: with
 * 2345 in it, half of 2345's own fall would pass for its sector's (measured 2026-12-22).
 */

/** Daily returns by trading date, on one price scale. */
export type DailyReturns = ReadonlyMap<string, number>

export interface DailyMoves {
  id: InstrumentId
  returns: DailyReturns
  /** Traded value over the days fitted; only its order matters. */
  turnover: number
}

/** The shares fitted on the days through `date`, for judging the trading day after it. */
export interface RelativeBasis {
  date: string
  /** How far the stock moves per move of the market index, the sector's own move held still. */
  market: number
  /** And per move of its peers; 0 without peers. */
  peers: number
  /** Standard deviation of what those two leave unexplained. */
  deviation: number
}

/** What the market and the peers did on one day; `peers` is `null` when only the market counts. */
interface CompanionDay {
  date: string
  market: number
  peers: number | null
}

export interface RelativeReference {
  index: InstrumentId
  /** The sector's name; `null` when only the market is compared with. */
  sector: string | null
  peers: InstrumentId[]
  /** For the market's last two days: whether the history ends with the judged day is unknown. */
  bases: RelativeBasis[]
  /** The companions on the history's last day, for judging that day once quotes are cleared. */
  last: CompanionDay | null
}

/**
 * Every stock of a sector against its market and the rest of the sector, small enough to store:
 * the peers are listed once. Read one stock's with {@link relativeReferenceOf}.
 */
export interface SectorShares {
  index: InstrumentId
  sector: string | null
  /** Most traded first; one more than are used, for the stock that is one of them. */
  ranked: InstrumentId[]
  members: Partial<Record<InstrumentId, Pick<RelativeReference, 'bases' | 'last'>>>
}

/**
 * TSMC is so much of the TAIEX that its own fall is the market's: measured against the index it
 * would seem to follow what it leads. It is compared with its peers alone, which still account
 * for 61% of its variance (2026-12-22).
 */
const LEADS_INDEX: InstrumentId = 'tse:2330'

const FIT_DAYS = 60
/** Days of the 60 the stock, its market and its peers must all have. */
const FIT_MIN_DAYS = 50
/** 20 explain as much as the whole sector and are quieter on days of a rout (2026-12-22). */
const PEERS = 20
/** Fewer others trading than this is a few stocks' news, not a sector's. */
const PEERS_MIN = 5

/**
 * Reduces daily candles (as traded, oldest first) to what the regression reads. `marketDays`:
 * the index's dates. Yahoo has no bar for a day without a trade, and a move over several days is
 * not one to compare with a day of the market's, so those are left out.
 */
export function dailyMoves(
  id: InstrumentId,
  candles: readonly Candle[],
  adjustments: readonly PriceAdjustment[],
  timeZone: string,
  marketDays?: readonly string[],
): DailyMoves {
  const factors = new Map<string, number>()
  for (const { date, before, reference } of adjustments) {
    factors.set(date, (factors.get(date) ?? 1) * (reference / before))
  }
  const dayBefore = marketDays && new Map(marketDays.map((date, i) => [date, marketDays[i - 1]]))
  // One more bar than days returned, and one more day for the second basis.
  const bars = candles
    .slice(-(FIT_DAYS + 2))
    .map((bar) => ({ ...bar, date: zonedClock(new Date(bar.time * 1000), timeZone).date }))
  const returns = new Map<string, number>()
  let turnover = 0
  for (const [i, bar] of bars.entries()) {
    const before = bars[i - 1]
    if (!before || before.close <= 0) continue
    turnover += bar.close * bar.volume
    if (dayBefore && dayBefore.get(bar.date) !== before.date) continue
    returns.set(bar.date, bar.close / (before.close * (factors.get(bar.date) ?? 1)) - 1)
  }
  return { id, returns, turnover }
}

/**
 * Fits every one of `members` against the index and, with a `sector`, against the others. A stock
 * with too little history in common with its market is left out.
 */
export function sectorShares(
  members: readonly DailyMoves[],
  index: DailyMoves,
  sector: string | null,
): SectorShares {
  const ranked = sector
    ? members
        .filter((member) => member.returns.size >= FIT_MIN_DAYS)
        .toSorted((a, b) => b.turnover - a.turnover)
        .slice(0, PEERS + 1)
    : []
  const dates = [...index.returns.keys()]
  const last = dates.at(-1)
  const shares: SectorShares = {
    index: index.id,
    sector: ranked.length > PEERS_MIN ? sector : null,
    ranked: ranked.length > PEERS_MIN ? ranked.map(({ id }) => id) : [],
    members: {},
  }
  const byId = new Map(ranked.map((member) => [member.id, member]))
  for (const own of members) {
    const peers = peersOf(shares, own.id).map((id) => byId.get(id)!)
    const bases = [dates.length - 1, dates.length].flatMap((end) => {
      const basis = fit(own, index, peers, dates.slice(Math.max(0, end - FIT_DAYS), end))
      return basis ? [basis] : []
    })
    if (bases.length === 0) continue
    const lastPeers =
      last && peers.length > 0 ? medianMove(peers.map((peer) => peer.returns.get(last))) : null
    shares.members[own.id] = {
      bases,
      last:
        last && (peers.length === 0 || lastPeers !== null)
          ? {
              date: last,
              market: short(index.returns.get(last)!),
              peers: lastPeers && short(lastPeers),
            }
          : null,
    }
  }
  return shares
}

const peersOf = ({ ranked }: SectorShares, id: InstrumentId) =>
  ranked.filter((peer) => peer !== id).slice(0, PEERS)

/** One stock's part of {@link sectorShares}; `null` when it was left out. */
export function relativeReferenceOf(
  shares: SectorShares,
  id: InstrumentId,
): RelativeReference | null {
  const own = shares.members[id]
  return own
    ? { index: shares.index, sector: shares.sector, peers: peersOf(shares, id), ...own }
    : null
}

/** Six digits are plenty, and half the size to store. */
const short = (value: number) => Number(value.toPrecision(6))

function fit(
  own: DailyMoves,
  index: DailyMoves,
  peers: readonly DailyMoves[],
  dates: readonly string[],
): RelativeBasis | null {
  const date = dates.at(-1)
  const days = dates.flatMap((day) => {
    const [y, m] = [own.returns.get(day), index.returns.get(day)]
    const g = peers.length > 0 ? medianMove(peers.map((peer) => peer.returns.get(day))) : 0
    if (y === undefined || m === undefined || g === null) return []
    return [{ y, m: own.id === LEADS_INDEX && peers.length > 0 ? 0 : m, g }]
  })
  if (!date || days.length < FIT_MIN_DAYS) return null
  const mean = (of: (day: (typeof days)[number]) => number) =>
    days.reduce((total, day) => total + of(day), 0) / days.length
  const [my, mm, mg] = [mean((d) => d.y), mean((d) => d.m), mean((d) => d.g)]
  const [vm, vg] = [mean((d) => (d.m - mm) ** 2), mean((d) => (d.g - mg) ** 2)]
  const both = mean((d) => (d.m - mm) * (d.g - mg))
  const [ym, yg] = [mean((d) => (d.y - my) * (d.m - mm)), mean((d) => (d.y - my) * (d.g - mg))]
  const spread = vm * vg - both ** 2
  // Only one of the two to go by, or peers that only ever move with the market.
  const apart = spread > 1e-6 * vm * vg
  const market = apart ? (ym * vg - yg * both) / spread : vm > 0 ? ym / vm : 0
  const share = apart ? (yg * vm - ym * both) / spread : vm === 0 && vg > 0 ? yg / vg : 0
  const rest = my - market * mm - share * mg
  const deviation = Math.sqrt(mean((d) => (d.y - market * d.m - share * d.g - rest) ** 2))
  return deviation > 1e-9
    ? { date, market: short(market), peers: short(share), deviation: short(deviation) }
    : null
}

/** The median of the moves there are; `null` with fewer than {@link PEERS_MIN}. */
function medianMove(moves: readonly (number | undefined)[]): number | null {
  const sorted = moves.filter((move) => move !== undefined).toSorted((a, b) => a - b)
  if (sorted.length < PEERS_MIN) return null
  const middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}

/** Today's move of an index or a peer, and the trading day it is of. */
export type CompanionMoves = Partial<Record<InstrumentId, { date: string; ratio: number }>>

export interface RelativeMove {
  index: InstrumentId
  /** Moves as ratios. `market` is `null` for the stock that leads its index: not compared with it. */
  market: number | null
  sector: string | null
  peers: number | null
  /** What the stock usually does when they move like this. */
  expected: number
  /** The rest of its move, and that in standard deviations. */
  excess: number
  times: number
}

/**
 * The stock's move of `date` (from its close of `since`) against its companions' of that day:
 * `today`'s, or with `null` the history's last. `waiting`: they have none of that day yet, as in
 * the first minute of a session. `null`: there is nothing to compare with, the stock having too
 * little history or not having traded the day before.
 */
export function relativeMove(
  reference: RelativeReference,
  today: CompanionMoves | null,
  { ratio, since, date }: { ratio: number; since: string; date: string },
): RelativeMove | 'waiting' | null {
  const basis = reference.bases.find((candidate) => candidate.date === since)
  if (!basis) return null
  const companions = today ? companionDay(reference, today, date) : reference.last
  if (companions?.date !== date) return today ? 'waiting' : null
  const { market, peers } = companions
  const expected = basis.market * market + basis.peers * (peers ?? 0)
  const excess = ratio - expected
  return {
    index: reference.index,
    // Fitted without the index (LEADS_INDEX), its share is exactly none.
    market: basis.market === 0 && peers !== null ? null : market,
    sector: reference.sector,
    peers,
    expected,
    excess,
    times: Math.abs(excess) / basis.deviation,
  }
}

function companionDay(
  { index, sector, peers }: RelativeReference,
  today: CompanionMoves,
  date: string,
): CompanionDay | null {
  const of = (id: InstrumentId) => {
    const move = today[id]
    return move?.date === date ? move.ratio : undefined
  }
  const market = of(index)
  const others = sector === null ? null : medianMove(peers.map(of))
  if (market === undefined || (sector !== null && others === null)) return null
  return { date, market, peers: others }
}
