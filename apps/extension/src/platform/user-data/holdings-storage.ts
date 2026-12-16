import { z } from 'zod/mini'

import {
  DEFAULT_HOLDINGS_SETTINGS,
  holdingKey,
  holdingRecord,
  type Holding,
  type HoldingsSettings,
  type HoldingsState,
} from '@/domain/holdings'
import { isInstrumentId, type InstrumentId } from '@tickside/core/domain/instrument'
import type { PositionRecord } from '@tickside/core/domain/position'

import { onKeysChanged, readKeys, removeKeys } from '../storage'
import { readFields, writeChangedFields, writeKeepingUnknown } from './compat'

/**
 * Layout in `chrome.storage.sync` (ADR 0020):
 *
 *   holdings              { v: 1, feeDiscount, minFee, minFeeOddLot, cashDividends }
 *   holding.<InstrumentId> { v: 1, trades: PositionRecord[] }  one item per instrument:
 *                                                               trades and adjustments
 *
 * Nothing is written until the user records something: no defaults are seeded.
 */
const SETTINGS_KEY = 'holdings'
const PREFIX = 'holding.'
/** Whether a sync key holds holdings (for the backup). */
export const isHoldingsKey = (key: string) => key === SETTINGS_KEY || key.startsWith(PREFIX)

const settingsSchema = z.object({
  v: z.literal(1),
  feeDiscount: z.number(),
  minFee: z.number(),
  minFeeOddLot: z.number(),
  cashDividends: z.enum(['income', 'reduce-cost']),
})

// Strict, like the adjustments: a record with a field this version does not know (a newer one's)
// makes the holding unreadable, so it is never rewritten without that field (ADR 0021).
const tradeSchema = z.strictObject({
  date: z.string(),
  side: z.enum(['buy', 'sell']),
  shares: z.number(),
  price: z.number(),
  fee: z.number(),
  tax: z.number(),
  opening: z.optional(z.literal(true)),
  dayTrade: z.optional(z.literal(true)),
  note: z.optional(z.string()),
})
// Splits and capital reductions (ADR 0020「分割與減資」). A version without them skips a holding
// that has one as unreadable (never rewriting it), rather than read half its history.
const adjustmentSchema = z.strictObject({
  date: z.string(),
  side: z.literal('adjust'),
  ratio: z.number().check(z.positive()),
  cashPerShare: z.optional(z.number()),
  note: z.optional(z.string()),
})
const holdingSchema = z.object({
  v: z.literal(1),
  trades: z.array(z.union([tradeSchema, adjustmentSchema])),
})

/** The settings as stored: flat, so each field is read and written on its own (ADR 0021). */
const storedSettings = ({ fees, cashDividends }: HoldingsSettings) => ({
  feeDiscount: fees.discount,
  minFee: fees.minFee,
  minFeeOddLot: fees.minFeeOddLot,
  cashDividends,
})

/** Field by field: one this version cannot read shows its default and stays in storage. */
function parseSettings(value: unknown): HoldingsSettings {
  const read: Partial<ReturnType<typeof storedSettings>> = readFields(
    value,
    1,
    settingsSchema.shape,
  )
  const { feeDiscount, minFee, minFeeOddLot, cashDividends } = {
    ...storedSettings(DEFAULT_HOLDINGS_SETTINGS),
    ...read,
  }
  return { fees: { discount: feeDiscount, minFee, minFeeOddLot }, cashDividends }
}

/** Drops the optional fields zod leaves as `undefined`, so a re-save writes what was read. */
function tidy(
  record: z.infer<typeof tradeSchema> | z.infer<typeof adjustmentSchema>,
): PositionRecord {
  if (record.side === 'adjust') {
    const { cashPerShare, note, ...rest } = record
    return { ...rest, ...(cashPerShare ? { cashPerShare } : {}), ...(note ? { note } : {}) }
  }
  const { opening, dayTrade, note, ...rest } = record
  return {
    ...rest,
    ...(opening ? { opening } : {}),
    ...(dayTrade ? { dayTrade } : {}),
    ...(note ? { note } : {}),
  }
}

export function parseHoldings(stored: Record<string, unknown>): HoldingsState {
  const holdings: Holding[] = []
  const unreadable: InstrumentId[] = []
  for (const [key, value] of Object.entries(stored)) {
    if (!key.startsWith(PREFIX)) continue
    const id = key.slice(PREFIX.length)
    const parsed = holdingSchema.safeParse(value)
    if (!isInstrumentId(id) || !parsed.success) {
      console.warn(`[tickside] skipping unreadable holding ${key}`)
      if (isInstrumentId(id)) unreadable.push(id)
      continue
    }
    holdings.push({ id, trades: parsed.data.trades.map(tidy) })
  }
  return {
    settings: parseSettings(stored[SETTINGS_KEY]),
    holdings,
    ...(unreadable.length > 0 ? { unreadable } : {}),
  }
}

export async function loadHoldings(): Promise<HoldingsState> {
  return parseHoldings(await readKeys('sync', null))
}

/** Only the given holdings and the settings (the background reads just what an alert needs). */
export async function loadHoldingsOf(ids: readonly string[]): Promise<HoldingsState> {
  return parseHoldings(await readKeys('sync', [SETTINGS_KEY, ...ids.map((id) => `${PREFIX}${id}`)]))
}

/**
 * Writes the difference between `previous` (what storage holds) and `next` in one write. Compared
 * by content, not reference: after a reload (this page's own write comes back as a change) the
 * stored copy is new objects with the same content, and rewriting every holding would put back
 * another device's older version of one this page never touched.
 */
export async function saveHoldings(next: HoldingsState, previous: HoldingsState): Promise<void> {
  const writes: Record<string, { v: number } & Record<string, unknown>> = {}
  const before = new Map(
    previous.holdings.map((holding) => [holding.id, JSON.stringify(holding.trades)]),
  )
  for (const holding of next.holdings) {
    if (before.get(holding.id) !== JSON.stringify(holding.trades)) {
      writes[holdingKey(holding.id)] = holdingRecord(holding)
    }
  }
  const kept = new Set(next.holdings.map((holding) => holding.id))
  const removed = previous.holdings.filter((holding) => !kept.has(holding.id))
  await writeKeepingUnknown(writes, () => Object.keys(holdingSchema.shape))
  await writeChangedFields(
    SETTINGS_KEY,
    1,
    storedSettings(next.settings),
    storedSettings(previous.settings),
  )
  await removeKeys(
    'sync',
    removed.map((holding) => holdingKey(holding.id)),
  )
}

/** Notifies when any holdings key changes (another page, or another device via sync). */
export function onHoldingsChanged(listener: () => void): () => void {
  return onKeysChanged('sync', (keys) => {
    if (keys.some(isHoldingsKey)) listener()
  })
}
