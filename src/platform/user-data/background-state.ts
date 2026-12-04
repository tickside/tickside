import { z } from 'zod/mini'

import type { InstrumentId } from '@/domain/instrument'

import { readKeys, writeKeys } from '../storage'

/**
 * The background worker's scratch state in `chrome.storage.local` (key `background`): it is
 * terminated when idle, so anything it must remember between ticks lives here (ADR 0009).
 */
export interface BackgroundState {
  /** Per instrument: was it at limit up on the previous check (for "limit up opened"). */
  previous: Partial<Record<InstrumentId, { atLimitUp: boolean }>>
  /** TWSE holiday dates with the time they were fetched. */
  holidays: { fetchedAt: number; dates: string[] } | null
  /** Last badge shown: restored when the browser restarts, and outside the session. */
  badge: { text: string; color: string; title: string } | null
}

const KEY = 'background'
const schema = z.object({
  v: z.literal(1),
  previous: z.optional(z.record(z.string(), z.object({ atLimitUp: z.boolean() }))),
  holidays: z.optional(z.nullable(z.object({ fetchedAt: z.number(), dates: z.array(z.string()) }))),
  badge: z.optional(
    z.nullable(z.object({ text: z.string(), color: z.string(), title: z.string() })),
  ),
})

export async function loadBackgroundState(): Promise<BackgroundState> {
  const parsed = schema.safeParse((await readKeys('local', [KEY]))[KEY])
  if (!parsed.success) return { previous: {}, holidays: null, badge: null }
  return {
    previous: parsed.data.previous ?? {},
    holidays: parsed.data.holidays ?? null,
    badge: parsed.data.badge ?? null,
  }
}

export async function saveBackgroundState(state: BackgroundState): Promise<void> {
  await writeKeys('local', { [KEY]: { v: 1, ...state } })
}
