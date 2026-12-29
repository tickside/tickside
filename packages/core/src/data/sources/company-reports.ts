import { z } from 'zod/mini'

import type { CompanyReport } from '../../domain/fundamentals'
import { instrumentId } from '../../domain/instrument'
import { isCommonStockCode, type ListingVenue } from '../../domain/market-day'

import { rowsOf } from '../http/skipped-rows'
import { cellNumber } from './roc-date'

/**
 * The latest quarter of every company, off three kinds of tables both exchanges publish
 * (data-sources §20). The same columns are named in Chinese in one table and in English in the
 * next, 上櫃's more than others; only what is needed is read.
 */
const text = z.optional(z.string())
const at = {
  公司代號: text,
  SecuritiesCompanyCode: text,
  年度: text,
  Year: text,
  季別: text,
  Season: text,
}
type At = { [Key in keyof typeof at]?: string | undefined }

/** Whose, and of when: without it none could be told apart from none being published. */
const isDated = (row: At) =>
  (row.公司代號 ?? row.SecuritiesCompanyCode) !== undefined &&
  (row.年度 ?? row.Year) !== undefined &&
  (row.季別 ?? row.Season) !== undefined

/** EPS of the year so far (`t187ap14`): every company, banks included. */
export const epsSchema = (where: { source: string; list: string }) =>
  rowsOf(
    z
      .pipe(
        z.object({ ...at, '基本每股盈餘(元)': text, 基本每股盈餘: text }),
        z.transform((row) => ({ ...row, eps: row['基本每股盈餘(元)'] ?? row.基本每股盈餘 })),
      )
      .check(
        z.refine((row) => row.eps !== undefined, 'no EPS'),
        z.refine(isDated, 'no company or quarter'),
      ),
    where,
  )
/** Margins of the year so far (`t187ap17`), percent: not of banks and insurers. */
export const marginsSchema = (where: { source: string; list: string }) =>
  rowsOf(
    z
      .pipe(
        z.record(z.string(), z.string()),
        z.transform((row) => {
          // 「毛利率(%)(營業毛利)/(營業收入)」 on one exchange, 「毛利率」 on the other.
          const of = (name: string) =>
            row[Object.keys(row).find((key) => key.startsWith(name)) ?? '']
          const own: At = row
          return { ...own, gross: of('毛利率'), operating: of('營業利益率'), net: of('稅後純益率') }
        }),
      )
      .check(
        z.refine((row) => row.gross !== undefined && row.net !== undefined, 'no margins'),
        z.refine(isDated, 'no company or quarter'),
      ),
    where,
  )
/** Balance sheets (`t187ap07`), of the kinds of company that tell current from other items. */
export const balanceSchema = (where: { source: string; list: string }) =>
  rowsOf(
    z
      .pipe(
        z.object({
          ...at,
          流動資產: z.string(),
          流動負債: z.string(),
          資產總計: text,
          資產總額: text,
          負債總計: text,
          負債總額: text,
        }),
        z.transform((row) => ({
          ...row,
          assets: row.資產總計 ?? row.資產總額,
          debts: row.負債總計 ?? row.負債總額,
        })),
      )
      .check(
        z.refine((row) => row.assets !== undefined && row.debts !== undefined, 'no totals'),
        z.refine(isDated, 'no company or quarter'),
      ),
    where,
  )

export interface ReportTables {
  eps: z.infer<ReturnType<typeof epsSchema>>
  margins: z.infer<ReturnType<typeof marginsSchema>>
  balances: z.infer<ReturnType<typeof balanceSchema>>
}

const codeOf = (row: At) => (row.公司代號 ?? row.SecuritiesCompanyCode ?? '').trim()
function quarterOf(row: At): string | null {
  const [year, quarter] = [cellNumber(row.年度 ?? row.Year), cellNumber(row.季別 ?? row.Season)]
  return year === null || quarter === null ? null : `${year + 1911}-Q${quarter}`
}
const keyOf = (row: At) => `${codeOf(row)} ${quarterOf(row)}`
const percent = (value: string | undefined) => {
  const number = cellNumber(value)
  return number === null ? null : number / 100
}
const over = (a: string | undefined, b: string | undefined) => {
  const [value, base] = [cellNumber(a), cellNumber(b)]
  return value === null || !base ? null : value / base
}

/**
 * One report a company, of the quarter its EPS is of. While reports come in the tables are not all
 * as far: what another says of an earlier quarter is left out, not mixed in.
 */
export function normalizeReports(
  venue: ListingVenue,
  { eps, margins, balances }: ReportTables,
): CompanyReport[] {
  const marginOf = new Map(margins.map((row) => [keyOf(row), row]))
  const balanceOf = new Map(balances.map((row) => [keyOf(row), row]))
  return eps.flatMap((row): CompanyReport[] => {
    const [code, quarter] = [codeOf(row), quarterOf(row)]
    if (!isCommonStockCode(code) || quarter === null) return []
    const [margin, balance] = [marginOf.get(keyOf(row)), balanceOf.get(keyOf(row))]
    return [
      {
        id: instrumentId(venue, code),
        quarter,
        eps: cellNumber(row.eps),
        grossMargin: percent(margin?.gross),
        operatingMargin: percent(margin?.operating),
        netMargin: percent(margin?.net),
        debtRatio: over(balance?.debts, balance?.assets),
        currentRatio: over(balance?.流動資產, balance?.流動負債),
      },
    ]
  })
}
