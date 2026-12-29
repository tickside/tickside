import { z } from 'zod/mini'

import type { CompanyMonth } from '../../domain/fundamentals'
import { instrumentId } from '../../domain/instrument'
import { isCommonStockCode, type ListingVenue } from '../../domain/market-day'

import { rowsOf } from '../http/skipped-rows'
import { cellNumber } from './roc-date'

/**
 * Both exchanges publish the same table of every company's latest month (data-sources §20); it is
 * also the one list that names each company's industry.
 */
export const monthlyRevenueSchema = (at: { source: string; list: string }) =>
  rowsOf(
    z.object({
      資料年月: z.string(),
      公司代號: z.string(),
      公司名稱: z.string(),
      產業別: z.string(),
      '營業收入-當月營收': z.string(),
      '營業收入-上月比較增減(%)': z.string(),
      '營業收入-去年同月增減(%)': z.string(),
      // Extra: the industries, which 選股 narrows by, must not fail for want of them.
      '累計營業收入-當月累計營收': z.nullish(z.string()),
      '累計營業收入-前期比較增減(%)': z.nullish(z.string()),
    }),
    at,
  )

/** The one industry the two name differently. */
const RENAMED: Readonly<Record<string, string>> = { 金融業: '金融保險業' }
/** Thousands of NT$. */
const UNIT = 1000

const ratio = (percent: string | null | undefined) => {
  const value = cellNumber(percent ?? undefined)
  return value === null ? null : value / 100
}

export function normalizeMonthlyRevenue(
  venue: ListingVenue,
  rows: z.infer<ReturnType<typeof monthlyRevenueSchema>>,
): CompanyMonth[] {
  return rows.flatMap((row): CompanyMonth[] => {
    const code = row.公司代號.trim()
    const month = /^(\d{2,3})(\d{2})$/.exec(row.資料年月.trim())
    if (!isCommonStockCode(code) || !month) return []
    const industry = row.產業別.trim()
    const revenue = cellNumber(row['營業收入-當月營收'])
    const ytd = cellNumber(row['累計營業收入-當月累計營收'] ?? undefined)
    return [
      {
        id: instrumentId(venue, code),
        name: row.公司名稱.trim(),
        industry: RENAMED[industry] ?? industry,
        month: `${Number(month[1]) + 1911}-${month[2]}`,
        revenue: revenue === null ? null : revenue * UNIT,
        mom: ratio(row['營業收入-上月比較增減(%)']),
        yoy: ratio(row['營業收入-去年同月增減(%)']),
        ytd: ytd === null ? null : ytd * UNIT,
        ytdYoy: ratio(row['累計營業收入-前期比較增減(%)']),
      },
    ]
  })
}
