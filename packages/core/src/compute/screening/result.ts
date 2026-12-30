import { venueOf, type InstrumentId } from '../../domain/instrument'
import type { ListingVenue } from '../../domain/market-day'
import type { Bars } from '../patterns/bars'
import type { Chart, FindOptions } from '../patterns/patterns'
import { finderOf, type Shape } from '../patterns/search'
import { kindOf, type StagedMatch, type StageKind } from '../patterns/stage'
import type { TradedRow } from '../stock-features/screen'
import type { Charts } from './charts'
import type { Judged } from './judge'

/** What screening the market finds: the exchanges put together, by shape, stage and industry. */

export interface ScreenRow extends Omit<TradedRow, 'code'> {
  id: InstrumentId
  /** Its bars of the period asked about, for a chart; `null` when there are too few. */
  bars: Bars | null
  /** Where the shape was found; `null` without one. */
  match: StagedMatch | null
  /** By bonus condition, in the order given, whether it is met; `null`: too little to tell. */
  bonuses: readonly (boolean | null)[]
}

/** How many bonuses it meets. */
export const metOf = ({ bonuses }: Pick<ScreenRow, 'bonuses'>) => bonuses.filter(Boolean).length

export interface Screening {
  /** The trading day judged; `null` until the first is in. */
  date: string | null
  /** Those that meet the most bonuses first, then the most alike, then the most traded. */
  rows: ScreenRow[]
  /** None is alike enough to a drawing: `rows` are those that come nearest. */
  closest: boolean
  /** Stocks looked at. */
  total: number
  /**
   * How many meet all but the conditions that are asked of one stock at a time (`narrow.ts`);
   * `null` without such a condition. With one, `stages` are of these, `industries` is empty, and
   * `without` is of these for the other conditions, and only while there are none.
   */
  candidates: number | null
  /**
   * Stocks, of the industries asked about, too new for a condition or the shape to tell, not
   * traded that day, or without hourly bars to go by.
   */
  unknown: number
  /** How many meet each condition by itself, in the order given. */
  alone: number[]
  /** How many more there would be without each condition. */
  without: number[]
  /** How many are how far along, whichever stage is asked for; all 0 for a shape without stages. */
  stages: Record<StageKind, number>
  /** Industries of what is found before any is picked, the most first; empty until known. */
  industries: { name: string; count: number }[]
}

export const NO_STAGES: Readonly<Record<StageKind, number>> = {
  forming: 0,
  'near-up': 0,
  'near-down': 0,
  'past-up': 0,
  'past-down': 0,
}
/** So many of those that come nearest, when none is alike enough. */
const CLOSEST = 10

export type Matches = ReadonlyMap<InstrumentId, StagedMatch>
/** Every stock `find` finds something in, whatever its conditions; but not `except`. */
export function matchesIn(
  charts: readonly (Charts | null)[],
  find: (chart: Chart) => StagedMatch | null,
  except: InstrumentId | null,
): Matches {
  const matches = new Map<InstrumentId, StagedMatch>()
  for (const own of charts) {
    for (const [id, chart] of own ?? []) {
      const match = id === except ? null : find(chart)
      if (match) matches.set(id, match)
    }
  }
  return matches
}

/** Whether a stock is in one of `within`; none, or not known yet which are in them: all are. */
export function industryFilter(
  within: readonly string[],
  industries: ReadonlyMap<InstrumentId, string> | null,
): (id: InstrumentId) => boolean {
  const picked = new Set(within)
  return (id) => picked.size === 0 || !industries || picked.has(industries.get(id) ?? '')
}

/** One exchange, as far as it is in. */
export interface ScreenedVenue {
  venue: ListingVenue
  judged: Judged | null
  charts: Charts | null
  /** `bonusesOf`; `null` without bonuses. */
  bonuses: ReadonlyMap<InstrumentId, readonly (boolean | null)[]> | null
}

export function screeningOf(
  venues: readonly ScreenedVenue[],
  {
    date,
    conditions,
    shape,
    options,
    matches,
    stage,
    except,
    within,
    industries,
  }: {
    date: string | null
    /** How many conditions `judged` is of. */
    conditions: number
    /** `null`: any. */
    shape: Shape | null
    options: FindOptions
    /** `matchesIn` of `shape`, which it cannot go without; `null` when that is. */
    matches: Matches | null
    /** Only those this far along; `null`: all. */
    stage: StageKind | null
    /** The one a drawing was taken from, which is no answer to itself. */
    except: InstrumentId | null
    /** In any of these industries; none: all. */
    within: readonly string[]
    industries: ReadonlyMap<InstrumentId, string> | null
  },
): Screening {
  const parts = venues.flatMap(({ judged }) => (judged ? [judged] : []))
  const met = parts.flatMap((part) => [...part.met])
  const byVenue = new Map(venues.map((one) => [one.venue as string, one]))
  const partOf = (id: InstrumentId) => byVenue.get(venueOf(id))
  const chartFor = (id: InstrumentId) => partOf(id)?.charts?.get(id)
  const inIndustry = industryFilter(within, industries)
  const each = Array.from({ length: conditions }, (_, i) => i)

  const stageOf = (id: InstrumentId) => {
    const own = matches?.get(id)?.stage
    return own ? kindOf(own) : null
  }
  const looksRight = (id: InstrumentId) =>
    !shape || ((matches?.has(id) ?? false) && (stage === null || stageOf(id) === stage))
  const found = met.filter(looksRight)
  const stages = { ...NO_STAGES }
  for (const id of met) {
    const own = stageOf(id)
    if (own && inIndustry(id)) stages[own] += 1
  }

  /** For a drawing only: a pattern is either there or not. */
  const nearestOf = (ids: readonly InstrumentId[]) => {
    const find = shape?.kind === 'drawing' ? finderOf(shape, { ...options, least: 0 }) : null
    if (!find) return []
    return ids
      .filter((id) => id !== except && inIndustry(id))
      .flatMap((id) => {
        const chart = chartFor(id)
        const match = chart && find(chart)
        return match ? [{ id, match }] : []
      })
      .toSorted((a, b) => b.match.score - a.match.score)
      .slice(0, CLOSEST)
  }
  const rowOf = (id: InstrumentId, match: StagedMatch | null): ScreenRow[] => {
    const row = partOf(id)?.judged?.traded.get(id)
    if (!row) return []
    const { code: _, ...figures } = row
    return [
      {
        ...figures,
        id,
        bars: chartFor(id)?.bars ?? null,
        match,
        bonuses: partOf(id)?.bonuses?.get(id) ?? [],
      },
    ]
  }
  const alike = found.filter(inIndustry).flatMap((id) => rowOf(id, matches?.get(id) ?? null))
  const nearest = alike.length > 0 ? [] : nearestOf(met)
  const rows = alike.length > 0 ? alike : nearest.flatMap(({ id, match }) => rowOf(id, match))

  const perIndustry = Map.groupBy(found, (id) => industries?.get(id))
  return {
    date,
    rows: rows.toSorted(
      (a, b) =>
        metOf(b) - metOf(a) ||
        (b.match?.score ?? 0) - (a.match?.score ?? 0) ||
        b.turnover - a.turnover,
    ),
    closest: nearest.length > 0,
    candidates: null,
    stages,
    total: parts.reduce((sum, { traded }) => sum + traded.size, 0),
    unknown: [
      ...parts.flatMap(({ unknown }) => [...unknown]),
      ...(shape ? met.filter((id) => id !== except && !chartFor(id)) : []),
    ].filter(inIndustry).length,
    alone: each.map((i) => parts.reduce((sum, { alone }) => sum + (alone[i] ?? 0), 0)),
    without: each.map((i) =>
      parts.reduce(
        (sum, { allBut }) =>
          sum + [...(allBut[i] ?? [])].filter((id) => looksRight(id) && inIndustry(id)).length,
        0,
      ),
    ),
    industries: [...perIndustry]
      .flatMap(([name, ids]) => (name ? [{ name, count: ids.length }] : []))
      .toSorted((a, b) => b.count - a.count),
  }
}
