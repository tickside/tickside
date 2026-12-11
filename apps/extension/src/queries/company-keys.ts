import { isIndex, venueOf, type InstrumentId } from '@tickside/core/domain/instrument'

/*
 * What every company query shares (ADR 0019), apart from the queries themselves so a view that
 * needs one small part (the share count behind 市值) does not pull the Yahoo parsers into its chunk.
 */

/** Taiwan listed securities only: Yahoo has no company history for US stocks (ADR 0019). */
export const isTaiwanSecurity = (id: InstrumentId) => {
  const venue = venueOf(id)
  return (venue === 'tse' || venue === 'otc') && !isIndex(id)
}

/**
 * It changes at most once a day (monthly revenue by the 10th, quarterly reports, announced
 * dividends, the share count, an ETF's holdings), so 12 hours fresh, and persisted (`company` in
 * queries/persistence.ts) so a popup reopened within that time shows it at once.
 */
export const COMPANY_STALE_MS = 12 * 60 * 60_000

/** Persisted: bump the version when a part's shape (core `domain/fundamentals.ts`) changes. */
export const companyKeys = {
  part: (part: string, id: InstrumentId, ...rest: string[]) =>
    ['company', 1, part, id, ...rest] as const,
}
