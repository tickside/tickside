import { isInstrumentId, type InstrumentId } from '@tickside/core/domain/instrument'

import { onKeysChanged, readKeys, removeKeys, writeKeys } from '../storage'

/**
 * Where a page should open on start, set by the background when a notification is clicked
 * (ADR 0009): an instrument, or the alerts page for a notification about several instruments.
 * Read once and cleared.
 */
export type PendingTarget = InstrumentId | 'alerts'

const KEY = 'navigation.pending'

export async function setPendingTarget(target: PendingTarget): Promise<void> {
  await writeKeys('local', { [KEY]: target })
}

export async function takePendingTarget(): Promise<PendingTarget | null> {
  const value = (await readKeys('local', [KEY]))[KEY]
  if (value === undefined) return null
  await removeKeys('local', [KEY])
  if (value === 'alerts') return value
  return typeof value === 'string' && isInstrumentId(value) ? value : null
}

/** Calls `open` with a pending target now and whenever one is set later (e.g. the panel is open). */
export function watchPendingTarget(open: (target: PendingTarget) => void): () => void {
  const take = () =>
    void takePendingTarget().then((target) => {
      if (target) open(target)
    })
  take()
  return onKeysChanged('local', (keys) => {
    if (keys.includes(KEY)) take()
  })
}

/**
 * What one surface hands to the other when the user switches between popup and side panel
 * (`navigation.handoff`): the open pages and scroll position, so the other surface continues
 * where this one was. The payload is validated by the app; it expires after a short while so a
 * stale handoff never reopens pages on a later, unrelated start.
 */
const HANDOFF_KEY = 'navigation.handoff'
const HANDOFF_MAX_AGE_MS = 15_000

/** `from` names the sending surface: it sees its own write too and must leave it alone. */
export async function writeHandoff(from: string, state: unknown): Promise<void> {
  await writeKeys('local', { [HANDOFF_KEY]: { at: Date.now(), from, state } })
}

/**
 * Calls `apply` with a fresh handoff from another surface, now or when one arrives (the sender
 * may still be saving when this page starts).
 */
export function watchHandoff(self: string, apply: (state: unknown) => void): () => void {
  const take = async () => {
    const value: unknown = (await readKeys('local', [HANDOFF_KEY]))[HANDOFF_KEY]
    if (typeof value !== 'object' || value === null || !('at' in value)) return
    if ('from' in value && value.from === self) return
    await removeKeys('local', [HANDOFF_KEY])
    const at = value.at
    const state = 'state' in value ? value.state : null
    if (typeof at === 'number' && Date.now() - at < HANDOFF_MAX_AGE_MS) apply(state)
  }
  void take()
  return onKeysChanged('local', (keys) => {
    if (keys.includes(HANDOFF_KEY)) void take()
  })
}
