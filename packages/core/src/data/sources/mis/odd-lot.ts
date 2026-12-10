import type { OddLotAfterHours, OddLotIntraday } from '../../../domain/odd-lot'
import { fromMisChannel, toMisChannel, type InstrumentId } from '../../../domain/instrument'

import { SourceError } from '../../http/errors'
import { requestJson } from '../../http/request'
import { misLimiter, MIS_API, MIS_SOURCE } from './client'
import { levels, positive, stockInfoResponseSchema, type StockInfoResponse } from './stock-info'

/**
 * `getOddInfo.jsp` rows have the same fields as `getStockInfo.jsp`, for the intraday odd-lot
 * book: prices as usual, but `v` and the level sizes in shares (verified 2026-12-08: 2330
 * 1,980,708 shares, last match 2,140).
 */
export function normalizeOddLots(
  response: StockInfoResponse,
): Record<InstrumentId, OddLotIntraday> {
  const result: Record<InstrumentId, OddLotIntraday> = {}
  for (const row of response.msgArray ?? []) {
    const id = fromMisChannel(row.ex, row.ch)
    const prevClose = positive(row.y)
    if (!id || prevClose === null) continue
    result[id] = {
      // A trade only: `pz` is a trial price before the first match (stock-info.ts).
      price: positive(row.z) ?? positive(row.trade?.z),
      prevClose,
      volume: positive(row.v),
      bids: levels(row.b, row.g),
      asks: levels(row.a, row.f),
      limitUp: positive(row.u),
      limitDown: positive(row.w),
      time: positive(row.tlong) ?? 0,
    }
  }
  return result
}

/** `20261208` + `14:30:00` in Taipei (UTC+8, no daylight saving). */
function taipeiTime(date: string | undefined, time: string | undefined): number | null {
  const d = /^(\d{4})(\d{2})(\d{2})$/.exec(date ?? '')
  if (!d || !/^\d{2}:\d{2}:\d{2}$/.test(time ?? '')) return null
  const ms = Date.parse(`${d[1]}-${d[2]}-${d[3]}T${time}+08:00`)
  return Number.isFinite(ms) ? ms : null
}

/**
 * The after-hours odd-lot auction from a `getStockInfo.jsp` response's `oz/ov/ob/oa/ot` fields
 * (verified 2026-12-08 against TWSE TWT53U: 2330 42,794 shares at 2,140). Rows without a match
 * time have no auction to report yet; neither do rows dated after `now`.
 */
export function normalizeAfterHoursOddLots(
  response: StockInfoResponse,
  now: number = Date.now(),
): Record<InstrumentId, OddLotAfterHours> {
  const result: Record<InstrumentId, OddLotAfterHours> = {}
  for (const row of response.msgArray ?? []) {
    const id = fromMisChannel(row.ex, row.ch)
    const time = taipeiTime(row.d, row.ot)
    // A match "later than now" is an earlier day's auction under today's date `d` (unverified
    // whether MIS does that before 14:30); its real date is unknown, so leave it out.
    if (!id || time === null || time > now + 60_000) continue
    result[id] = {
      price: positive(row.oz),
      prevClose: positive(row.y),
      volume: positive(row.ov),
      bid: positive(row.ob),
      ask: positive(row.oa),
      time,
    }
  }
  return result
}

async function request(
  endpoint: 'getOddInfo.jsp' | 'getStockInfo.jsp',
  ids: readonly InstrumentId[],
  signal?: AbortSignal,
): Promise<StockInfoResponse> {
  const channels = ids.map(toMisChannel).join('|')
  const url = `${MIS_API}/${endpoint}?ex_ch=${encodeURIComponent(channels)}&json=1&delay=0&_=${Date.now()}`
  const response = await requestJson(url, stockInfoResponseSchema, {
    source: MIS_SOURCE,
    signal,
    limiter: misLimiter,
  })
  if (response.rtcode !== '0000') {
    throw new SourceError('upstream', MIS_SOURCE, `rtcode ${response.rtcode}`, { url })
  }
  return response
}

/** The intraday odd-lot book for TWSE / TPEx securities, in one request. */
export async function fetchMisOddLots(
  ids: readonly InstrumentId[],
  signal?: AbortSignal,
): Promise<Record<InstrumentId, OddLotIntraday>> {
  if (ids.length === 0) return {}
  return normalizeOddLots(await request('getOddInfo.jsp', ids, signal))
}

/** The latest after-hours odd-lot auction for TWSE / TPEx securities, in one request. */
export async function fetchMisAfterHoursOddLots(
  ids: readonly InstrumentId[],
  signal?: AbortSignal,
): Promise<Record<InstrumentId, OddLotAfterHours>> {
  if (ids.length === 0) return {}
  return normalizeAfterHoursOddLots(await request('getStockInfo.jsp', ids, signal))
}
