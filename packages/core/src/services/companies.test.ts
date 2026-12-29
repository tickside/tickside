import { beforeEach, expect, it, vi } from 'vitest'

import type * as RateLimiterModule from '../data/http/rate-limiter'
import { fetchCompanyEarnings } from './companies'

/** The network is the only fake. */
vi.mock('../data/http/rate-limiter', async (original) => ({
  ...(await original<typeof RateLimiterModule>()),
  createRateLimiter: () => ({ schedule: <T>(task: () => Promise<T>) => task() }),
}))

interface Row {
  pe: string
  close: number
  quarter: string
}
/** By date and code, what each exchange has. */
let days: Record<string, Record<string, Row>>
/** Shares of each by date. */
let shares: Record<string, number>

const dash = (text: string) =>
  text.includes('/')
    ? text.replaceAll('/', '-')
    : `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6)}`

const table = (fields: string[], data: unknown[][], date?: string) =>
  Response.json({ stat: 'OK', date, fields, data, tables: [{ fields, data }] })

function answer(address: string): Response {
  const url = new URL(address)
  const query = (name: string) => dash(url.searchParams.get(name) ?? '')
  const date = query('date')
  const rows = Object.entries(days[date] ?? {})
  const compact = date.replaceAll('-', '')
  if (address.includes('MI_QFIIS')) {
    if (!shares[date]) return Response.json({ stat: '查詢日期大於可查詢最大日期，請重新查詢!' })
    return table(
      ['證券代號', '發行股數'],
      rows.map(([code]) => [code, String(shares[date])]),
      compact,
    )
  }
  if (address.includes('BWIBBU_d')) {
    if (rows.length === 0) return Response.json({ stat: '很抱歉，沒有符合條件的資料!' })
    return table(
      ['證券代號', '收盤價', '殖利率(%)', '本益比', '股價淨值比', '財報年/季'],
      rows.map(([code, r]) => [code, String(r.close), '1', r.pe, '1', r.quarter]),
      compact,
    )
  }
  if (address.includes('peQryDate')) {
    return table(
      ['股票代號', '本益比', '殖利率(%)', '股價淨值比', '財報年/季'],
      rows.map(([code, r]) => [code, r.pe, '1', '1', r.quarter]),
      compact,
    )
  }
  return table(
    ['代號', '收盤 ', '發行股數 '],
    rows.map(([code, r]) => [code, String(r.close), String(shares[date])]),
    compact,
  )
}

const NOW = '2026-12-28'
/** The Friday: 2025-12-28 was a Sunday. */
const AGO = '2025-12-26'
beforeEach(() => {
  shares = { [NOW]: 1_050_000, [AGO]: 1_000_000 }
  days = {
    [NOW]: { 1101: { pe: '20.00', close: 100, quarter: '115/3' } },
    [AGO]: { 1101: { pe: '25.00', close: 100, quarter: '114/3' } },
  }
  vi.stubGlobal('fetch', async (url: string) => answer(url))
})
const only = async (venue: 'tse' | 'otc' = 'tse', date = NOW) =>
  (await fetchCompanyEarnings(venue, date))[0]

it('works both years out from the P/E of the day and of the last one a year before', async () => {
  expect(await only()).toEqual({
    id: 'tse:1101',
    quarter: '2026-Q3',
    eps: 5,
    before: { eps: 4 },
    sameShares: true,
  })
})

it('goes back to the last day that both tables have', async () => {
  days['2026-12-29'] = { 1101: { pe: '1.00', close: 100, quarter: '115/3' } }
  expect(await only('tse', '2026-12-29')).toMatchObject({ eps: 5, sameShares: true })
})

it('goes back to the last day out', async () => {
  expect(await only('tse', '2026-12-29')).toMatchObject({ eps: 5, before: { eps: 4 } })
})

it('has the prices of 上櫃 from its closes', async () => {
  for (const [day, quarter] of [
    [NOW, '115Q3'],
    [AGO, '114Q3'],
  ] as const) {
    days[day]![1101]!.quarter = quarter
  }
  expect(await only('otc')).toMatchObject({ id: 'otc:1101', eps: 5, before: { eps: 4 } })
})

it('tells a loss, then and now, from a year it does not have', async () => {
  days[AGO]![1101]!.pe = '-'
  expect(await only()).toMatchObject({ eps: 5, before: { eps: null } })
  days[AGO] = { 1102: days[AGO]![1101]! }
  expect(await only()).toMatchObject({ eps: 5, before: null })
  days[NOW]![1101]!.pe = '-'
  expect(await only()).toMatchObject({ eps: null })
})

it('compares the same quarter only', async () => {
  days[NOW]![1101]!.quarter = '115/2'
  expect(await only()).toMatchObject({ quarter: '2026-Q2', before: null })
})

it('knows whose shares are not the same', async () => {
  expect(await only()).toMatchObject({ sameShares: true })
  shares[NOW] = 1_100_000
  // A stock dividend of 10%.
  expect(await only()).toMatchObject({ sameShares: true })
  shares[NOW] = 3_010_000
  expect(await only()).toMatchObject({ sameShares: false })
  shares[NOW] = 400_000
  expect(await only()).toMatchObject({ sameShares: false })
})

it('gives up when the exchange has none for weeks', async () => {
  days = {}
  await expect(fetchCompanyEarnings('tse', NOW)).rejects.toThrow('no valuations')
})
