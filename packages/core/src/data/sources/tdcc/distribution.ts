import type { ShareholderDistribution } from '../../../domain/chips'
import { createRateLimiter, sharedLimiterStore } from '../../http/rate-limiter'
import { SourceError } from '../../http/errors'
import { requestText } from '../../http/request'

// docs/research/data-sources.md §7.1. One CSV for the whole market, latest week only, ~2.4 MB:
// callers cache it (ADR 0013); never fetch it on a popup open.

export const TDCC_SOURCE = 'tdcc'
const URL = 'https://opendata.tdcc.com.tw/getOD.ashx?id=1-5'
const HEADER = '資料日期,證券代號,持股分級,人數,股數,占集保庫存數比例%'
/** Level 16 is TDCC's adjustment row, 17 the total. */
const ADJUSTMENT = 16
const TOTAL = 17

const tdccLimiter = createRateLimiter({
  limit: 2,
  windowMs: 60_000,
  store: sharedLimiterStore('tickside:limiter:tdcc'),
})

function fail(message: string): never {
  throw new SourceError('schema', TDCC_SOURCE, message)
}

const integer = (text: string | undefined, line: number) => {
  const n = Number(text)
  return Number.isFinite(n) && text !== '' ? n : fail(`line ${line}: not a number: ${text}`)
}

/** Distributions keyed by security code (`2330`, `00631L`), as TDCC lists them. */
export function parseDistributionCsv(csv: string): Map<string, ShareholderDistribution> {
  const lines = csv.replace(/^﻿/, '').split(/\r?\n/)
  if (lines[0]?.trim() !== HEADER) fail(`unexpected header: ${lines[0]?.slice(0, 80)}`)
  const result = new Map<string, ShareholderDistribution>()
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]!
    if (line.trim() === '') continue
    const [date, rawCode, level, holders, shares, ratio] = line.split(',')
    const code = rawCode?.trim()
    if (!date || !/^\d{8}$/.test(date) || !code) fail(`line ${i + 1}: malformed row`)
    let entry = result.get(code)
    if (!entry) {
      entry = {
        date: `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`,
        levels: [],
        totalHolders: 0,
        totalShares: 0,
      }
      result.set(code, entry)
    }
    const n = integer(level, i + 1)
    if (n === TOTAL) {
      entry.totalHolders = integer(holders, i + 1)
      entry.totalShares = integer(shares, i + 1)
    } else if (n !== ADJUSTMENT) {
      entry.levels.push({
        level: n,
        holders: integer(holders, i + 1),
        shares: integer(shares, i + 1),
        ratio: integer(ratio, i + 1) / 100,
      })
    }
  }
  return result
}

/** The latest week's distribution for every security. Large: cache the result. */
export async function fetchTdccDistribution(
  signal?: AbortSignal,
): Promise<Map<string, ShareholderDistribution>> {
  const csv = await requestText(URL, {
    source: TDCC_SOURCE,
    signal,
    limiter: tdccLimiter,
    timeoutMs: 30_000,
  })
  return parseDistributionCsv(csv)
}
