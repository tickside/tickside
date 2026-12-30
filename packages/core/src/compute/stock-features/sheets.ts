import { isCommonStockCode, type MarketDay } from '../../domain/market-day'
import type { MarketSheet, SheetId } from '../../domain/market-sheet'
import type { StockHistory } from './history'

/**
 * The whole market's reports by day as each stock's series (ADR 0027), so that a condition reads
 * the same of one stock's page and of the market.
 */

/** Yahoo's figures, which a stock's own page goes by, are these [verified 2026-12-30]. */
const lots = (shares: number) => Math.sign(shares) * Math.floor(Math.abs(shares) / 1000 + 0.5)

/** One stock on one day. */
interface StockDay {
  date: string
  /** Its figure by column; `undefined` when it is not in the sheet. */
  figure: (column: string) => number | undefined
  /** Shares traded, `null` for no trade. */
  volume: number | null
}

const SERIES_OF: Readonly<Record<SheetId, (days: readonly StockDay[]) => StockHistory>> = {
  institutional: (days) => {
    // Only those an institution traded are listed: of the others none was bought, and one that did
    // not trade at all breaks a run too. So do Yahoo's figures [verified 2026-12-30].
    const exact = (column: string) => days.map(({ figure }) => (figure(column) ?? 0) / 1000)
    const net = (column: string) => days.map(({ figure }) => lots(figure(column) ?? 0))
    return {
      institutional: {
        date: days.map(({ date }) => date),
        foreign: net('foreign'),
        trust: net('trust'),
        exact: {
          foreign: exact('foreign'),
          trust: exact('trust'),
          total: exact('total'),
          volume: days.map(({ volume }) => (volume ?? 0) / 1000),
        },
      },
    }
  },
  ownership: (days) => ({
    ownership: {
      date: days.map(({ date }) => date),
      foreign: days.map(({ figure }) => figure('foreign') ?? null),
    },
  }),
  margin: (days) => {
    // Without margin trading, or none any more, there is none of it: no condition is unknown for
    // that. Before it had any, there is no telling what the days would have been.
    const last = days.findLastIndex(({ figure }) => figure('balance') !== undefined)
    const of = (column: string) =>
      days.map(({ figure }, i) => figure(column) ?? (i > last ? 0 : null))
    return {
      margin: {
        date: days.map(({ date }) => date),
        balance: of('balance'),
        rest: {
          limit: of('limit'),
          marginable: of('marginable'),
          short: of('short'),
          shortLimit: of('shortLimit'),
          shortable: of('shortable'),
          offset: of('offset'),
        },
      },
    }
  },
  // Left out is one that may not be day-traded, as those under 處置: none of it was.
  dayTrades: (days) => ({
    dayTrades: {
      date: days.map(({ date }) => date),
      lots: days.map(({ figure }) => (figure('shares') ?? 0) / 1000),
      volume: days.map(({ volume }) => (volume ?? 0) / 1000),
      allowed: days.map(({ figure }) => Number(figure('shares') !== undefined)),
    },
  }),
}

/**
 * Every common stock's series out of `sheets`, by code, over the trading days in `days` (both of
 * one venue, oldest first) up to the last with a sheet, and back as far as none is missing: past a
 * gap, 「五天前」 would be another day.
 */
export function sheetSeries(
  sheet: SheetId,
  sheets: readonly MarketSheet[],
  days: readonly MarketDay[],
): Map<string, StockHistory> {
  const byDate = new Map(sheets.map((one) => [one.date, one]))
  const end = days.findLastIndex(({ date }) => byDate.has(date))
  let start = end
  while (start > 0 && byDate.has(days[start - 1]!.date)) start--
  const stocks = new Map<string, StockDay[]>()
  for (const day of end < 0 ? [] : days.slice(start, end + 1)) {
    const { codes, columns } = byDate.get(day.date)!
    const rowOf = new Map(codes.map((code, row) => [code, row]))
    const volumeOf = new Map(
      day.codes.map((code, row) => [code, Number.isNaN(day.close[row]) ? null : day.volume[row]!]),
    )
    for (const code of new Set([...volumeOf.keys(), ...rowOf.keys(), ...stocks.keys()])) {
      if (!isCommonStockCode(code)) continue
      const row = rowOf.get(code)
      // Not listed yet, as far as these days tell.
      if (!stocks.has(code) && row === undefined && volumeOf.get(code) == null) continue
      const own = stocks.get(code) ?? []
      stocks.set(code, own)
      own.push({
        date: day.date,
        figure: (column) => (row === undefined ? undefined : columns[column]?.[row]),
        volume: volumeOf.get(code) ?? null,
      })
    }
  }
  return new Map([...stocks].map(([code, own]) => [code, SERIES_OF[sheet](own)]))
}
