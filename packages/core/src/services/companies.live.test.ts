import { expect, it } from 'vitest'

import { fetchCompanyEarnings, fetchCompanyReports, fetchListings } from './companies'

/** Contract checks against the real exchanges (`pnpm test:live`). */
const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)
const share = <T>(rows: readonly T[], has: (row: T) => boolean) =>
  rows.filter(has).length / rows.length

it('has every company’s latest quarter, size and EPS of two years', async () => {
  const [reports, otcReports, listed, earnings, otcEarnings] = await Promise.all([
    fetchCompanyReports('tse'),
    fetchCompanyReports('otc'),
    fetchListings('tse'),
    fetchCompanyEarnings('tse', yesterday),
    fetchCompanyEarnings('otc', yesterday),
  ])
  expect(reports.length).toBeGreaterThan(900)
  expect(otcReports.length).toBeGreaterThan(700)
  // All but banks and insurers, on either exchange: a renamed column would leave none.
  for (const rows of [reports, otcReports]) {
    expect(share(rows, (row) => row.eps !== null)).toBeGreaterThan(0.95)
    expect(share(rows, (row) => row.grossMargin !== null)).toBeGreaterThan(0.8)
    expect(share(rows, (row) => row.debtRatio !== null)).toBeGreaterThan(0.8)
  }
  expect(listed.find(({ code }) => code === '2330')?.shares).toBeGreaterThan(2e10)
  // Fewer are comparable while a quarter's reports come in, on other days than last year.
  for (const rows of [earnings, otcEarnings]) {
    expect(rows.length).toBeGreaterThan(700)
    expect(share(rows, (row) => row.before !== null)).toBeGreaterThan(0.3)
    expect(share(rows, (row) => row.sameShares)).toBeGreaterThan(0.6)
  }
}, 90_000)
