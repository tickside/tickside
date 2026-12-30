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
import { TWSE_SOURCE, twseLimiter } from './client'

// docs/research/data-sources.md §20.

const from = (list: string) => ({ source: TWSE_SOURCE, list })

export const normalizeTwseInstitutional = (response: SheetResponse, date: string) =>
  readSheet(
    response,
    { sheet: 'institutional', venue: 'tse', date },
    from('T86'),
    (fields, fail) => {
      const at = (name: string) => columnNamed(fields, name, fail)
      const [foreign, trust] = [at('外陸資買賣超股數(不含外資自營商)'), at('投信買賣超股數')]
      const total = at('三大法人買賣超股數')
      return {
        code: at('證券代號'),
        names: ['foreign', 'trust', 'total'],
        read: (cell) => [cell(foreign), cell(trust), cell(total)],
      }
    },
  )

export const normalizeTwseOwnership = (response: SheetResponse, date: string) =>
  readSheet(
    response,
    { sheet: 'ownership', venue: 'tse', date },
    from('MI_QFIIS'),
    (fields, fail) => {
      const at = (name: string) => columnNamed(fields, name, fail)
      const [held, issued] = [at('全體外資及陸資持有股數'), at('發行股數')]
      return {
        code: at('證券代號'),
        names: ['foreign'],
        read: (cell, failRow) => ownershipOf(cell(held), cell(issued), failRow),
      }
    },
  )

/** Its columns have the same names twice over: 融資 first, then 融券. */
export const normalizeTwseMargin = (response: SheetResponse, date: string) =>
  readSheet(
    response,
    { sheet: 'margin', venue: 'tse', date },
    from('MI_MARGN'),
    (fields, fail) => {
      const twice = (name: string): [number, number] => {
        const at = fields.flatMap((field, i) => (field === name ? [i] : []))
        return at.length === 2 ? [at[0]!, at[1]!] : fail(`has ${at.length} of ${name}`)
      }
      const [balance, short] = twice('今日餘額')
      const [limit, shortLimit] = twice('次一營業日限額')
      const [offset, note] = [
        columnNamed(fields, '資券互抵', fail),
        columnNamed(fields, '註記', fail),
      ]
      return {
        code: columnNamed(fields, '代號', fail),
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
    1,
  )

export const normalizeTwseDayTrades = (response: SheetResponse, date: string) =>
  readDayTrades(response, { venue: 'tse', date }, from('TWTB4U'))

const request = (report: string, selectType: string, date: string, signal?: AbortSignal) =>
  requestJson(
    `https://www.twse.com.tw/rwd/zh/${report}?date=${date.replaceAll('-', '')}&selectType=${selectType}&response=json`,
    sheetSchema,
    { source: TWSE_SOURCE, signal, limiter: twseLimiter, timeoutMs: 20_000 },
  )

/** Every listed security an institution traded on `date` (~190 KB); `null` when there is none. */
export const fetchTwseInstitutional = async (
  date: string,
  signal?: AbortSignal,
): Promise<MarketSheet | null> =>
  normalizeTwseInstitutional(await request('fund/T86', 'ALLBUT0999', date, signal), date)

/** What foreigners hold of every listed security on `date` (~170 KB). */
export const fetchTwseOwnership = async (
  date: string,
  signal?: AbortSignal,
): Promise<MarketSheet | null> =>
  normalizeTwseOwnership(await request('fund/MI_QFIIS', 'ALLBUT0999', date, signal), date)

/** Margin trading of every listed security that has it, as of `date` (~130 KB). */
export const fetchTwseMargin = async (
  date: string,
  signal?: AbortSignal,
): Promise<MarketSheet | null> =>
  normalizeTwseMargin(await request('marginTrading/MI_MARGN', 'ALL', date, signal), date)

/** Day trades of every listed security that may be, on `date` (~75 KB). */
export const fetchTwseDayTrades = async (
  date: string,
  signal?: AbortSignal,
): Promise<MarketSheet | null> =>
  normalizeTwseDayTrades(await request('dayTrading/TWTB4U', 'All', date, signal), date)
