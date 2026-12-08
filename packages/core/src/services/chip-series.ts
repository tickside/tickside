import {
  CHIP_SERIES_DAYS,
  institutionalSeries,
  marginSeries,
  type InstitutionalSeries,
  type MarginSeries,
} from '../compute/chip-series'
import {
  fetchYahooInstitutionalHistory,
  fetchYahooMarginHistory,
} from '../data/sources/yahoo/chips'
import type { InstrumentId } from '../domain/instrument'

/**
 * Recent chip series for alert conditions (compute/chip-series.ts), one Yahoo request per
 * security; the source limits its own rate. A security whose request fails or returns no days is
 * left out; the call fails only when every request does.
 */
export function fetchInstitutionalSeries(
  ids: readonly InstrumentId[],
  signal?: AbortSignal,
): Promise<Partial<Record<InstrumentId, InstitutionalSeries>>> {
  return collect(ids, async (id) =>
    institutionalSeries(await fetchYahooInstitutionalHistory(id, CHIP_SERIES_DAYS, signal)),
  )
}

export function fetchMarginSeries(
  ids: readonly InstrumentId[],
  signal?: AbortSignal,
): Promise<Partial<Record<InstrumentId, MarginSeries>>> {
  return collect(ids, async (id) =>
    marginSeries(await fetchYahooMarginHistory(id, CHIP_SERIES_DAYS, signal)),
  )
}

async function collect<T>(
  ids: readonly InstrumentId[],
  fetchOne: (id: InstrumentId) => Promise<T | null>,
): Promise<Partial<Record<InstrumentId, T>>> {
  const results = await Promise.allSettled(ids.map(fetchOne))
  const series: Partial<Record<InstrumentId, T>> = {}
  let failure: unknown = null
  results.forEach((result, i) => {
    if (result.status === 'rejected') failure ??= result.reason
    else if (result.value !== null) series[ids[i]!] = result.value
  })
  if (failure !== null && Object.keys(series).length === 0) throw failure
  return series
}
