import { z } from 'zod/mini'

import type { EtfNav } from '../../../domain/etf'
import { parseInstrumentId, type InstrumentId } from '../../../domain/instrument'

import { requestJson } from '../../http/request'
import { rowsOf } from '../../http/skipped-rows'
import { misLimiter, MIS_SOURCE } from './client'

export const MIS_ETF_NAV_URL = 'https://mis.twse.com.tw/stock/data/all_etf.txt'

// One group per issuer. Issuers write numbers as numbers, plain strings or comma-grouped
// strings (`"1,969,040,000"`), and spell `rtCode` / `rtcode` differently: verified 2026-12-08.
const cell = z.optional(z.nullable(z.union([z.string(), z.number()])))
const etfNavRowSchema = z.object({
  a: z.string(),
  b: z.optional(z.string()),
  c: cell,
  d: cell,
  e: cell,
  f: cell,
  g: cell,
  h: cell,
  i: z.optional(z.string()),
  j: z.optional(z.string()),
})
// Both levels are independent (ADR 0022): an ETF row, and an issuer's whole group, since issuers
// write the file each their own way and one issuer's change should not blank the other ~370 ETFs.
const etfNavSchema = z.object({
  a1: rowsOf(
    z.object({
      msgArray: z.optional(rowsOf(etfNavRowSchema, { source: MIS_SOURCE, list: 'all_etf' })),
    }),
    { source: MIS_SOURCE, list: 'all_etf/issuer' },
  ),
})
export { etfNavSchema as misEtfNavSchema }

function num(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  const trimmed = value.replaceAll(',', '').trim()
  if (trimmed === '' || trimmed === '-') return null
  const n = Number(trimmed)
  return Number.isFinite(n) ? n : null
}

/** `20261208` + `13:30:45` in Taipei (UTC+8, no daylight saving). */
function taipeiTime(date: string | undefined, time: string | undefined): number {
  const d = /^(\d{4})(\d{2})(\d{2})$/.exec(date ?? '')
  if (!d || !/^\d{2}:\d{2}:\d{2}$/.test(time ?? '')) return 0
  const ms = Date.parse(`${d[1]}-${d[2]}-${d[3]}T${time}+08:00`)
  return Number.isFinite(ms) ? ms : 0
}

/**
 * Every ETF in the file, by code. The file does not say whether an ETF is listed on TWSE or
 * TPEx (bond ETFs such as 00679B trade on TPEx), so callers match by code.
 */
export function normalizeEtfNav(response: z.infer<typeof etfNavSchema>): Map<string, EtfNav> {
  const result = new Map<string, EtfNav>()
  for (const group of response.a1) {
    for (const row of group.msgArray ?? []) {
      const estimatedNav = num(row.f)
      if (estimatedNav === null || estimatedNav <= 0) continue
      const premiumPercent = num(row.g)
      result.set(row.a.trim(), {
        estimatedNav,
        price: num(row.e),
        premium: premiumPercent === null ? null : premiumPercent / 100,
        prevNav: num(row.h),
        units: num(row.c),
        unitsChange: num(row.d),
        time: taipeiTime(row.i, row.j),
      })
    }
  }
  return result
}

/**
 * Every ETF's estimated NAV, by code (`0050`, `00679B`): one ~65 KB file covers all ~370 ETFs,
 * listed and OTC alike, so one request serves any number of them (a cache keyed on the whole
 * file, rather than per ETF, fetches it once for all).
 */
export async function fetchMisEtfNavAll(signal?: AbortSignal): Promise<Record<string, EtfNav>> {
  const response = await requestJson(`${MIS_ETF_NAV_URL}?_=${Date.now()}`, etfNavSchema, {
    source: MIS_SOURCE,
    signal,
    limiter: misLimiter,
  })
  return Object.fromEntries(normalizeEtfNav(response))
}

/** Estimated NAVs for the given Taiwan-listed ETFs; ids the file lacks are left out. */
export async function fetchMisEtfNav(
  ids: readonly InstrumentId[],
  signal?: AbortSignal,
): Promise<Record<InstrumentId, EtfNav>> {
  if (ids.length === 0) return {}
  const byCode = await fetchMisEtfNavAll(signal)
  const result: Record<InstrumentId, EtfNav> = {}
  for (const id of ids) {
    const nav = byCode[parseInstrumentId(id).code]
    if (nav) result[id] = nav
  }
  return result
}
