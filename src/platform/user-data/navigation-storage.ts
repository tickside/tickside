import { isInstrumentId, type InstrumentId } from '@/domain/instrument'

import { onKeysChanged, readKeys, removeKeys, writeKeys } from '../storage'

/**
 * An instrument a page should open on start, set by the background when a notification is clicked
 * (ADR 0009). Read once and cleared.
 */
const KEY = 'navigation.pending'

export async function setPendingInstrument(id: InstrumentId): Promise<void> {
  await writeKeys('local', { [KEY]: id })
}

export async function takePendingInstrument(): Promise<InstrumentId | null> {
  const value = (await readKeys('local', [KEY]))[KEY]
  if (value === undefined) return null
  await removeKeys('local', [KEY])
  return typeof value === 'string' && isInstrumentId(value) ? value : null
}

/** Calls `open` with a pending instrument now and whenever one is set later (e.g. the panel is open). */
export function watchPendingInstrument(open: (id: InstrumentId) => void): () => void {
  const take = () =>
    void takePendingInstrument().then((id) => {
      if (id) open(id)
    })
  take()
  return onKeysChanged('local', (keys) => {
    if (keys.includes(KEY)) take()
  })
}
