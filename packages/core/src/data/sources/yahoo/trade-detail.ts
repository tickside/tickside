import { z } from 'zod/mini'

import { toYahooSymbol, type InstrumentId } from '../../../domain/instrument'
import type {
  TradeSnapshotPage,
  VolumeBin,
  VolumeProfile,
  VolumeProfilePeriod,
} from '../../../domain/trade-detail'
import { requestJson } from '../../http/request'
import { SourceError } from '../../http/errors'
import { YAHOO_RESOURCE, YAHOO_SOURCE, yahooLimiter } from './client'

// docs/research/data-sources.md §15. Unofficial: found in Yahoo's front-end code; Taiwan
// securities only (an index answers 400, a US symbol 404).

const text = z.optional(z.nullable(z.string()))

const num = (value: string | null | undefined): number | null => {
  if (value === null || value === undefined || value === '' || value === '-') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

const pagination = z.object({
  resultsTotal: z.union([z.number(), z.string()]),
  nextOffset: z.optional(z.nullable(z.union([z.number(), z.string()]))),
})

const symbolOf = (id: InstrumentId) => encodeURIComponent(toYahooSymbol(id))

// ── Volume at price: StockServices.priceByVolumes ────────────────────────────────────────────

export const volumeProfileSchema = z.object({
  date: z.string(),
  support: text,
  resistance: text,
  priceByVolumes: z.array(
    z.object({ price: text, priceFrom: text, priceTo: text, volumeK: z.string() }),
  ),
})

export function normalizeVolumeProfile(
  response: z.infer<typeof volumeProfileSchema>,
  period: VolumeProfilePeriod,
): VolumeProfile {
  const bins = response.priceByVolumes.flatMap((row): VolumeBin[] => {
    const volume = num(row.volumeK)
    const from = num(row.priceFrom) ?? num(row.price)
    const to = num(row.priceTo) ?? num(row.price)
    if (volume === null || from === null || to === null) return []
    return [{ from, to, volume }]
  })
  return {
    period,
    date: response.date.slice(0, 10),
    bins: bins.toSorted((a, b) => b.to - a.to),
    support: num(response.support),
    resistance: num(response.resistance),
  }
}

/**
 * The day's volume at every traded price (live during the session, a few seconds behind the
 * quote), or the last quarter's in ten ranges with Yahoo's support and resistance.
 */
export async function fetchYahooVolumeProfile(
  id: InstrumentId,
  period: VolumeProfilePeriod,
  signal?: AbortSignal,
): Promise<VolumeProfile> {
  const range = period === 'quarter' ? 'period=quarter;' : ''
  const url = `${YAHOO_RESOURCE}/StockServices.priceByVolumes;${range}symbol=${symbolOf(id)}`
  const response = await requestJson(url, volumeProfileSchema, {
    source: YAHOO_SOURCE,
    signal,
    limiter: yahooLimiter,
  })
  return normalizeVolumeProfile(response, period)
}

// ── Time and sales: StockServices.priceByTimes ───────────────────────────────────────────────

export const tradeSnapshotsSchema = z.object({
  priceByTimes: z.array(z.object({ time: z.string(), price: text, change: text, volumeK: text })),
  pagination,
})

/**
 * Rows without a price or volume are dropped. The rows' `limitUp` and `limitDown` are not read:
 * a trade at the limit price still came with `false` (8478 on 2026-12-11, data-sources §15).
 */
export function normalizeTradeSnapshots(
  response: z.infer<typeof tradeSnapshotsSchema>,
): TradeSnapshotPage {
  const snapshots = response.priceByTimes.flatMap((row) => {
    const time = Date.parse(row.time)
    const price = num(row.price)
    const volume = num(row.volumeK)
    if (!Number.isFinite(time) || price === null || volume === null) return []
    return [{ time, price, change: num(row.change), volume }]
  })
  const { resultsTotal, nextOffset } = response.pagination
  const total = Number(resultsTotal)
  const next = nextOffset === null || nextOffset === undefined ? null : Number(nextOffset)
  if (!Number.isInteger(total) || (next !== null && !Number.isInteger(next))) {
    throw new SourceError(
      'schema',
      YAHOO_SOURCE,
      `priceByTimes: pagination ${resultsTotal} / ${nextOffset}`,
    )
  }
  return { snapshots, total, nextOffset: next }
}

/**
 * Thirty 5-second snapshots, newest first, from `offset` rows back (0: the latest). Yahoo ignores
 * any page size and time parameter (verified 2026-12-11).
 */
export async function fetchYahooTradeSnapshots(
  id: InstrumentId,
  offset = 0,
  signal?: AbortSignal,
): Promise<TradeSnapshotPage> {
  const at = offset > 0 ? `;offset=${offset}` : ''
  const url = `${YAHOO_RESOURCE}/StockServices.priceByTimes;symbol=${symbolOf(id)}${at}`
  const response = await requestJson(url, tradeSnapshotsSchema, {
    source: YAHOO_SOURCE,
    signal,
    limiter: yahooLimiter,
  })
  return normalizeTradeSnapshots(response)
}
