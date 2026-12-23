import { institutionalSeries, marginSeries } from '../compute/stock-features/history'
import {
  fetchYahooInstitutionalHistory,
  fetchYahooMarginHistory,
} from '../data/sources/yahoo/chips'
import type { InstrumentId } from '../domain/instrument'

/** Days an alert's conditions read: a run counts up to this many. */
const ALERT_CHIP_DAYS = 60

/**
 * Recent chip series for alert conditions (compute/stock-features), one Yahoo request per
 * security; the source limits its own rate. A security whose request fails or returns no days is
 * left out; the call fails only when every request does.
 */
export function fetchInstitutionalSeries(ids: readonly InstrumentId[], signal?: AbortSignal) {
  return collect(ids, async (id) =>
    institutionalSeries(await fetchYahooInstitutionalHistory(id, ALERT_CHIP_DAYS, signal)),
  )
}

export function fetchMarginSeries(ids: readonly InstrumentId[], signal?: AbortSignal) {
  return collect(ids, async (id) =>
    marginSeries(await fetchYahooMarginHistory(id, ALERT_CHIP_DAYS, signal)),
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
