// Shared reading of TWSE's and TPEx's whole-market tables (data-sources §19): closes of every
// security for a day, and the lists of price adjustments. Read by column name. A row that does
// not read fails the table whole (ADR 0022): closes are counted and averaged, and an adjustment
// left out would bend a moving average without a sign of it.

import type {
  DayChange,
  DayChanges,
  ListingVenue,
  MarketDay,
  PriceAdjustment,
} from '../../domain/market-day'
import { rocToIso } from './roc-date'

type Fail = (message: string) => never

/** Column names as sent carry stray spaces and line breaks (`收盤 `, `最後買量<br>(張數)`). */
const columnOf = (fields: readonly string[], names: readonly string[], fail: Fail) => {
  const at = fields.findIndex((field) => names.includes(field.trim()))
  return at < 0 ? fail(`no column ${names.join(' / ')}`) : at
}

/** `1,234.5`; dashes (`--`, `----`), and `0.00` in TPEx's early years, mean no trade: `NaN`. */
function price(text: string | undefined, fail: Fail): number {
  const trimmed = (text ?? '').trim()
  if (/^-+$/.test(trimmed)) return NaN
  const value = Number(trimmed.replaceAll(',', ''))
  if (trimmed === '' || !Number.isFinite(value) || value < 0) return fail(`price ${text}`)
  return value === 0 ? NaN : value
}

function amount(text: string | undefined, fail: Fail): number {
  const trimmed = (text ?? '').trim()
  const value = Number(trimmed.replaceAll(',', ''))
  return trimmed !== '' && Number.isFinite(value) && value >= 0 ? value : fail(`amount ${text}`)
}

const CLOSE_COLUMNS = {
  code: ['證券代號', '代號'],
  open: ['開盤價', '開盤'],
  high: ['最高價', '最高'],
  low: ['最低價', '最低'],
  close: ['收盤價', '收盤'],
  volume: ['成交股數'],
  turnover: ['成交金額', '成交金額(元)'],
} as const

/** Whether `fields` are those of the closes table: TWSE answers it among nine others. */
export const isClosesTable = (fields: readonly string[] | undefined) =>
  fields !== undefined &&
  [CLOSE_COLUMNS.code, CLOSE_COLUMNS.close].every((names) =>
    fields.some((field) => (names as readonly string[]).includes(field.trim())),
  )

export function readMarketDay(
  { venue, date }: { venue: ListingVenue; date: string },
  table: { fields: readonly string[]; data: readonly (readonly string[])[] },
  fail: Fail,
): MarketDay {
  const { fields, data } = table
  const at = (key: keyof typeof CLOSE_COLUMNS) => columnOf(fields, CLOSE_COLUMNS[key], fail)
  const column = (key: keyof typeof CLOSE_COLUMNS, read: typeof price) => {
    const index = at(key)
    return Float64Array.from(data, (row) =>
      read(row[index], (message) => fail(`${key} of ${row[codeAt]}: ${message}`)),
    )
  }
  const codeAt = at('code')
  return {
    venue,
    date,
    codes: data.map((row) => row[codeAt]?.trim() || fail('a row without a code')),
    open: column('open', price),
    high: column('high', price),
    low: column('low', price),
    close: column('close', price),
    volume: column('volume', amount),
    turnover: column('turnover', amount),
  }
}

/**
 * Each traded security's close and change. `changeOf` reads the exchange's own way of writing the
 * change: `null` where it says the closes do not compare.
 */
export function readDayChanges(
  table: { fields: readonly string[]; data: readonly (readonly string[])[] },
  changeOf: (cell: (name: string) => string) => number | null,
  fail: Fail,
): DayChanges {
  const { fields, data } = table
  const [codeAt, closeAt, volumeAt] = [
    columnOf(fields, CLOSE_COLUMNS.code, fail),
    columnOf(fields, CLOSE_COLUMNS.close, fail),
    columnOf(fields, CLOSE_COLUMNS.volume, fail),
  ]
  const changes = new Map<string, DayChange>()
  for (const row of data) {
    const code = row[codeAt]?.trim() || fail('a row without a code')
    const close = price(row[closeAt], (message) => fail(`close of ${code}: ${message}`))
    if (Number.isNaN(close)) continue
    const change = changeOf((name) => (row[columnOf(fields, [name], fail)] ?? '').trim())
    if (Number.isNaN(change)) fail(`change of ${code}`)
    const volume = amount(row[volumeAt], (message) => fail(`volume of ${code}: ${message}`))
    changes.set(code, { close, change, volume })
  }
  return changes
}

const ADJUSTMENT_COLUMNS = {
  date: ['資料日期', '除權息日期', '恢復買賣日期'],
  code: ['股票代號', 'ETF代號', '代號', '證券代號'],
  before: ['除權息前收盤價', '停止買賣前收盤價格', '最後交易日之收盤價格'],
  reference: ['除權息參考價', '恢復買賣參考價', '減資恢復買賣開始日參考價格', '恢復買賣開始參考價'],
} as const

/** `115年09月01日`, `115/09/01` and `1150901` all → `2026-09-01`. */
const eventDate = (text: string) => rocToIso(text.replaceAll(/[年月日/]/g, ''))

export function readAdjustments(
  table: { fields: readonly string[]; data: readonly (readonly string[])[] },
  fail: Fail,
): PriceAdjustment[] {
  // A period without events: TPEx still sends its fields, TWSE sends no table at all.
  if (table.data.length === 0) return []
  const at = (key: keyof typeof ADJUSTMENT_COLUMNS) =>
    columnOf(table.fields, ADJUSTMENT_COLUMNS[key], fail)
  const [dateAt, codeAt, beforeAt, referenceAt] = [
    at('date'),
    at('code'),
    at('before'),
    at('reference'),
  ]
  // Only the ex-dividend tables have it.
  const dividendsOnlyAt = table.fields.findIndex((name) => name.trim() === '減除股利參考價')
  return table.data.map((row) => {
    const code = row[codeAt]?.trim() || fail('a row without a code')
    const text = row[dateAt] ?? ''
    const [before, reference] = [price(row[beforeAt], fail), price(row[referenceAt], fail)]
    if (Number.isNaN(before) || Number.isNaN(reference)) fail(`${code} ${text} without prices`)
    const dividendsOnly = dividendsOnlyAt < 0 ? Number.NaN : price(row[dividendsOnlyAt], fail)
    return {
      code,
      date: eventDate(text) ?? fail(`date ${text}`),
      before,
      reference,
      ...(!Number.isNaN(dividendsOnly) && dividendsOnly !== reference && { dividendsOnly }),
    }
  })
}
