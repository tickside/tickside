import { z } from 'zod/mini'

import { readKeys, writeKeys } from '../storage'

/** Per-device UI state (`chrome.storage.local`, key `ui`): not worth syncing across machines. */
export interface UiState {
  activeGroupId: string | null
}

const KEY = 'ui'
const uiSchema = z.object({ v: z.literal(1), activeGroupId: z.optional(z.nullable(z.string())) })

export async function loadUiState(): Promise<UiState> {
  const parsed = uiSchema.safeParse((await readKeys('local', [KEY]))[KEY])
  return { activeGroupId: parsed.success ? (parsed.data.activeGroupId ?? null) : null }
}

export async function saveUiState(state: UiState): Promise<void> {
  await writeKeys('local', { [KEY]: { v: 1, ...state } })
}
