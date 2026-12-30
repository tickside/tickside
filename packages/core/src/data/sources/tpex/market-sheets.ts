import type { MarketSheet } from '../../../domain/market-sheet'
import { requestJson } from '../../http/request'
import {
  columnNamed,
  MARGIN_NAMES,
  marginRow,
  ownershipOf,
  readDayTrades,
  readSheet,
  sheetSchema,
  type SheetResponse,
} from '../sheet-table'
import { TPEX_SOURCE, tpexLimiter } from './client'

// docs/research/data-sources.md §20.

const from = (list: string) => ({ source: TPEX_SOURCE, list })

/**
 * Its columns are 買進股數, 賣出股數 and 買賣超股數 seven times over, without a word of whose: 外資,
 * 外資自營商, the two together, 投信, 自營商 on its own account, hedging, and together. So they go
 * by their places, and each row has to add up, which it would not if one were put in between.
 */
const NET = { foreign: 4, foreignDealer: 7, foreignAll: 10, trust: 13, dealer: 22, total: 23 }
const COLUMNS = 24

export const normalizeTpexInstitutional = (response: SheetResponse, date: string) =>
  readSheet(
    response,
    { sheet: 'institutional', venue: 'otc', date },
    from('insti/dailyTrade'),
    (fields, fail) => {
      if (fields.length !== COLUMNS) fail(`has ${fields.length} columns`)
      return {
        code: 0,
        names: ['foreign', 'trust', 'total'],
        read: (cell, failRow) => {
          const [foreign, trust, total] = [cell(NET.foreign), cell(NET.trust), cell(NET.total)]
          const isWhole =
            foreign + trust + cell(NET.dealer) === total &&
            foreign + cell(NET.foreignDealer) === cell(NET.foreignAll)
          return isWhole ? [foreign, trust, total] : failRow('does not add up')
        },
      }
    },
  )

export const normalizeTpexOwnership = (response: SheetResponse, date: string) =>
  readSheet(
    response,
    { sheet: 'ownership', venue: 'otc', date },
    from('insti/qfii'),
    (fields, fail) => {
      // `發行股數(A)`, `僑外資及陸資持有股數(C)`: the letters are for the formulas in other names.
      const at = (name: string) => {
        const found = fields.findIndex((field) => field.trim().startsWith(name))
        return found < 0 ? fail(`has no ${name}`) : found
      }
      const [held, issued] = [at('僑外資及陸資持有股數'), at('發行股數')]
      return {
        code: at('代號'),
        names: ['foreign'],
        read: (cell, failRow) => ownershipOf(cell(held), cell(issued), failRow),
      }
    },
  )

export const normalizeTpexMargin = (response: SheetResponse, date: string) =>
  readSheet(
    response,
    { sheet: 'margin', venue: 'otc', date },
    from('margin/balance'),
    (fields, fail) => {
      const at = (name: string) => columnNamed(fields, name, fail)
      const [balance, limit, short] = [at('資餘額'), at('資限額'), at('券餘額')]
      const [shortLimit, note, offset] = [at('券限額'), at('備註'), at('資券相抵(張)')]
      return {
        code: at('代號'),
        names: MARGIN_NAMES,
        read: (cell, _, text) =>
          marginRow({
            balance: cell(balance),
            limit: cell(limit),
            short: cell(short),
            shortLimit: cell(shortLimit),
            offset: cell(offset),
            note: text(note),
          }),
      }
    },
  )

export const normalizeTpexDayTrades = (response: SheetResponse, date: string) =>
  readDayTrades(response, { venue: 'otc', date }, from('intraday/stat'))

const request = (report: string, date: string, signal?: AbortSignal) =>
  requestJson(
    `https://www.tpex.org.tw/www/zh-tw/${report}date=${encodeURIComponent(date.replaceAll('-', '/'))}&response=json`,
    sheetSchema,
    { source: TPEX_SOURCE, signal, limiter: tpexLimiter, timeoutMs: 20_000 },
  )

/** Every OTC security an institution traded on `date` (~140 KB); `null` when there is none. */
export const fetchTpexInstitutional = async (
  date: string,
  signal?: AbortSignal,
): Promise<MarketSheet | null> =>
  normalizeTpexInstitutional(
    await request('insti/dailyTrade?type=Daily&sect=EW&', date, signal),
    date,
  )

/** What foreigners hold of every OTC company on `date` (~80 KB). */
export const fetchTpexOwnership = async (
  date: string,
  signal?: AbortSignal,
): Promise<MarketSheet | null> =>
  normalizeTpexOwnership(await request('insti/qfii?', date, signal), date)

/** Margin trading of every OTC security that has it, as of `date` (~110 KB). */
export const fetchTpexMargin = async (
  date: string,
  signal?: AbortSignal,
): Promise<MarketSheet | null> =>
  normalizeTpexMargin(await request('margin/balance?', date, signal), date)

/** Day trades of every OTC security that may be, on `date` (~50 KB). */
export const fetchTpexDayTrades = async (
  date: string,
  signal?: AbortSignal,
): Promise<MarketSheet | null> =>
  normalizeTpexDayTrades(await request('intraday/stat?type=Daily&', date, signal), date)
