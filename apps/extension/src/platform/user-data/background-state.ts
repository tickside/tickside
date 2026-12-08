import { z } from 'zod/mini'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { QuoteSample } from '@tickside/core/domain/quote'

import { readKeys, writeKeys } from '../storage'

/**
 * The background worker's scratch state in `chrome.storage.local` (key `background`): it is
 * terminated when idle, so anything it must remember between ticks lives here (ADR 0009).
 */
export interface BackgroundState {
  /** Recent samples per watched instrument (minutes of today), for event and window metrics. */
  samples: Partial<Record<InstrumentId, QuoteSample[]>>
  /** Alert × instrument pairs (`pairKey`) whose conditions held on their last check. */
  held: string[]
  /** TWSE holiday dates with the time they were fetched. */
  holidays: { fetchedAt: number; dates: string[] } | null
  /** Last badge shown: restored when the browser restarts, and outside the session. */
  badge: { text: string; color: string; title: string } | null
  /** Whether candle history for K-line alerts is stored (`alert-history-storage`). */
  history: boolean
}

export const EMPTY_BACKGROUND_STATE: BackgroundState = {
  samples: {},
  held: [],
  holidays: null,
  badge: null,
  history: false,
}

const KEY = 'background'
const nullableNumber = z.nullable(z.number())
const sampleSchema = z.object({
  t: z.number(),
  price: nullableNumber,
  high: nullableNumber,
  low: nullableNumber,
  atLimitUp: z.boolean(),
})
// Fields are optional so state from an older version still loads (v1 had `previous`, now unused).
const schema = z.object({
  v: z.literal(1),
  samples: z.optional(z.record(z.string(), z.array(sampleSchema))),
  held: z.optional(z.array(z.string())),
  holidays: z.optional(z.nullable(z.object({ fetchedAt: z.number(), dates: z.array(z.string()) }))),
  badge: z.optional(
    z.nullable(z.object({ text: z.string(), color: z.string(), title: z.string() })),
  ),
  history: z.optional(z.boolean()),
})

export async function loadBackgroundState(): Promise<BackgroundState> {
  const parsed = schema.safeParse((await readKeys('local', [KEY]))[KEY])
  if (!parsed.success) return { ...EMPTY_BACKGROUND_STATE }
  return {
    samples: parsed.data.samples ?? {},
    held: parsed.data.held ?? [],
    holidays: parsed.data.holidays ?? null,
    badge: parsed.data.badge ?? null,
    history: parsed.data.history ?? false,
  }
}

export async function saveBackgroundState(state: BackgroundState): Promise<void> {
  await writeKeys('local', { [KEY]: { v: 1, ...state } })
}
