/**
 * What there is only a stock at a time, a request each: some 13 minutes for the whole market.
 *
 * - `brokers`: net buying of the day's top branches (主力), lots.
 * - `holders`: what holders of over 1,000 lots have of the shares, a ratio, by week.
 */
export const STOCK_DATASETS = ['brokers', 'holders'] as const
export type StockDataset = (typeof STOCK_DATASETS)[number]

/**
 * One of them of one security, as it is kept for many.
 */
export interface StockRows {
  /** Oldest first; empty where the source has nothing of it. */
  date: string[]
  value: number[]
  /** When the source was asked (epoch ms). */
  asked: number
}

/** Asked for, but without `day` yet. A week of the holders is good for every day after it. */
export const isBehind = (dataset: StockDataset, { date }: StockRows, day: string) =>
  dataset === 'brokers' && (date.at(-1) ?? '') < day
