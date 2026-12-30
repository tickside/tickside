import type { MarketSheet } from '../../../domain/market-sheet'
import { requestJson } from '../../http/request'
import {
  columnNamed,
  ownershipOf,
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

const request = (report: string, date: string, signal?: AbortSignal) =>
  requestJson(
    `https://www.twse.com.tw/rwd/zh/fund/${report}?date=${date.replaceAll('-', '')}&selectType=ALLBUT0999&response=json`,
    sheetSchema,
    { source: TWSE_SOURCE, signal, limiter: twseLimiter, timeoutMs: 20_000 },
  )

/** Every listed security an institution traded on `date` (~190 KB); `null` when there is none. */
export const fetchTwseInstitutional = async (
  date: string,
  signal?: AbortSignal,
): Promise<MarketSheet | null> =>
  normalizeTwseInstitutional(await request('T86', date, signal), date)

/** What foreigners hold of every listed security on `date` (~170 KB). */
export const fetchTwseOwnership = async (
  date: string,
  signal?: AbortSignal,
): Promise<MarketSheet | null> =>
  normalizeTwseOwnership(await request('MI_QFIIS', date, signal), date)
