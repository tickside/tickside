import { z } from 'zod/mini'

import { SourceError } from '../../http/errors'
import { requestText } from '../../http/request'
import { holdingSkippedRows, rowsOf } from '../../http/skipped-rows'
import { CMONEY_ORIGIN, CMONEY_SOURCE, cmoneyLimiter } from './client'
import { readNuxtProperties } from './nuxt-state'

// data-sources §18: any concept page of the forum carries, in its Nuxt state, the members of all
// 315 CMoney groups (classStockSortDataMap) and the index change of 244 of them
// (classStockOverviewMap). The concept index page does not: its maps are empty.

/** A concept page; which one does not matter, they all carry every group. */
export const CMONEY_GROUPS_PAGE = `${CMONEY_ORIGIN}/forum/concept/C50020`

/**
 * CMoney's three families: 概念股_… (157, themes such as CoWoS or 重電), industries split finer
 * than the exchanges' sectors (87, 電子上游-ABF…), and 集團股_… (71, no index).
 */
export type CmoneyGroupKind = 'concept' | 'industry' | 'conglomerate'

export interface CmoneyGroup {
  /** CMoney's id, `C50020`; also the forum page `/forum/concept/<id>`. */
  id: string
  kind: CmoneyGroupKind
  /** Without the family prefix: `水資源`, `台塑`; industries keep theirs: `電子上游-ABF`. */
  name: string
  /** Stock codes as CMoney lists them, without a market (`2330`, `910322`). */
  codes: string[]
  /**
   * The group index's change as ratios (CMoney's own index, [inferred] weighted by market value:
   * ABF's -1.65% on 2026-12-14 against an equal-weighted -2.91%). `null` for groups without an
   * index (集團股) or a field CMoney leaves empty (7 groups had no week or month on 2026-12-14).
   */
  change: { day: number | null; week: number | null; month: number | null } | null
  /**
   * The TAIEX change the same day, as a ratio: `increase - relativeIncrease`, the same for every
   * group (verified 2026-12-14 over 237 groups). It dates the figures (services/cmoney-groups.ts).
   */
  marketChange: number | null
}

const sortEntry = z.object({ id: z.string(), constituentStocks: z.string(), name: z.string() })
const nullableNumber = z.optional(z.nullable(z.number()))
const overviewEntry = z.object({
  id: z.string(),
  increase: nullableNumber,
  weeklyIncrease: nullableNumber,
  monthlyIncrease: nullableNumber,
  relativeIncrease: nullableNumber,
})
export const cmoneyStateSchema = z.object({
  classStockSortDataMap: rowsOf(z.tuple([z.string(), sortEntry]), {
    source: CMONEY_SOURCE,
    list: 'classStockSortDataMap',
  }),
  classStockOverviewMap: z.array(z.tuple([z.string(), overviewEntry])),
})

const PREFIXES: readonly [string, CmoneyGroupKind][] = [
  ['概念股_', 'concept'],
  ['集團股_', 'conglomerate'],
]

const ratio = (percent: number | null | undefined) =>
  percent === null || percent === undefined ? null : Number((percent / 100).toFixed(6))

export function normalizeCmoneyGroups(state: z.infer<typeof cmoneyStateSchema>): CmoneyGroup[] {
  const overview = new Map(state.classStockOverviewMap.map(([, o]) => [o.id, o]))
  return state.classStockSortDataMap.map(([, entry]) => {
    const prefix = PREFIXES.find(([p]) => entry.name.startsWith(p))
    const o = overview.get(entry.id)
    const day = ratio(o?.increase)
    const relative = ratio(o?.relativeIncrease)
    return {
      id: entry.id,
      kind: prefix?.[1] ?? 'industry',
      name: prefix ? entry.name.slice(prefix[0].length) : entry.name,
      codes: entry.constituentStocks
        .split('、')
        .map((c) => c.trim())
        .filter(Boolean),
      change: o ? { day, week: ratio(o.weeklyIncrease), month: ratio(o.monthlyIncrease) } : null,
      marketChange: day === null || relative === null ? null : Number((day - relative).toFixed(6)),
    }
  })
}

/** Every CMoney group with its members and index change: one ~1 MB page. */
export async function fetchCmoneyGroups(signal?: AbortSignal): Promise<CmoneyGroup[]> {
  const html = await requestText(CMONEY_GROUPS_PAGE, {
    source: CMONEY_SOURCE,
    signal,
    limiter: cmoneyLimiter,
  })
  return parseCmoneyGroupsPage(html)
}

/** A Map's entries for the schema; anything else as it is, for the schema to reject. */
const entriesOf = (value: unknown) => (value instanceof Map ? [...value] : value)

export function parseCmoneyGroupsPage(html: string): CmoneyGroup[] {
  const raw = readNuxtProperties(
    html,
    ['classStockSortDataMap', 'classStockOverviewMap'],
    CMONEY_SOURCE,
  )
  const parsed = holdingSkippedRows(() => {
    const result = cmoneyStateSchema.safeParse({
      classStockSortDataMap: entriesOf(raw.classStockSortDataMap),
      classStockOverviewMap: entriesOf(raw.classStockOverviewMap),
    })
    if (!result.success) {
      throw new SourceError(
        'schema',
        CMONEY_SOURCE,
        `groups: ${result.error.message.slice(0, 200)}`,
      )
    }
    return result
  })
  if (parsed.data.classStockSortDataMap.length === 0) {
    throw new SourceError('upstream', CMONEY_SOURCE, 'the page lists no groups')
  }
  return normalizeCmoneyGroups(parsed.data)
}
