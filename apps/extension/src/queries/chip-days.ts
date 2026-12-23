import { CHIP_DAYS } from '@tickside/core/compute/stock-features/history'
import {
  fetchYahooInstitutionalHistory,
  fetchYahooMarginHistory,
} from '@tickside/core/data/sources/yahoo/chips'
import type { StockInstitutionalDay, StockMarginDay } from '@tickside/core/domain/chips'
import { postCloseDue } from '@tickside/core/domain/publication'

import type { PostCloseSource } from './post-close'

/**
 * The last {@link CHIP_DAYS} days of 法人 and 資券, oldest first, for the 籌碼 tab, the tags under
 * the header and the watchlist's 今日焦點 alike. Their own module: the watchlist's chunk must not
 * carry the rest of `chips.ts`.
 */
export const institutionalDays: PostCloseSource<StockInstitutionalDay[]> = {
  name: 'institutional',
  shape: 1,
  shared: true,
  fetch: async (_client, id, signal) => ({
    data: await fetchYahooInstitutionalHistory(id, CHIP_DAYS, signal),
  }),
  // The day of the trading, then that of the foreign holding, which comes later.
  asOf: (days) =>
    days.length === 0
      ? ''
      : `${days.at(-1)!.date}|${days.findLast((d) => d.foreignHolding !== null)?.date ?? ''}`,
  due: (known, now, holidays) => postCloseDue('institutional', known, now, holidays),
}

export const marginDays: PostCloseSource<StockMarginDay[]> = {
  name: 'margin',
  shape: 1,
  shared: true,
  fetch: async (_client, id, signal) => ({
    data: await fetchYahooMarginHistory(id, CHIP_DAYS, signal),
  }),
  asOf: (days) => days.at(-1)?.date ?? '',
  due: (known, now, holidays) => postCloseDue('margin', known, now, holidays),
}
