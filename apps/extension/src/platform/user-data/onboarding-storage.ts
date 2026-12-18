import { z } from 'zod/mini'

import { NEW_ONBOARDING, type OnboardingState } from '@/domain/onboarding'

import { onKeysChanged, readKeys } from '../storage'
import { readFields, writeChangedFields } from './compat'

/**
 * Where the user is in onboarding (ADR 0023), synced (`chrome.storage.sync`, key `onboarding`) so
 * a second computer or a reinstall does not tour again. Not in the backup, and losing it only
 * replays the tour once. Read and written field by field like the settings (ADR 0021).
 */
const KEY = 'onboarding'

const onboardingSchema = z.object({
  v: z.literal(1),
  tourDone: z.optional(z.boolean()),
  tourStep: z.optional(z.int().check(z.nonnegative())),
  hintsSeen: z.optional(z.array(z.string())),
})

export async function loadOnboarding(): Promise<OnboardingState> {
  const fields: Partial<OnboardingState> = readFields(
    (await readKeys('sync', [KEY]))[KEY],
    1,
    onboardingSchema.shape,
  )
  return { ...NEW_ONBOARDING, ...fields }
}

/** Writes only the fields that changed from `previous`, onto what storage holds. */
export async function saveOnboarding(
  next: OnboardingState,
  previous: OnboardingState,
): Promise<void> {
  await writeChangedFields(KEY, 1, { ...next }, { ...previous })
}

export function onOnboardingChanged(listener: () => void): () => void {
  return onKeysChanged('sync', (keys) => {
    if (keys.includes(KEY)) listener()
  })
}
