/**
 * Onboarding (ADR 0023): a first-run tour of the home screen, then a few one-off hints, each
 * shown at the moment its behaviour suggests the need. Pure rules; storage and UI live elsewhere.
 */

/** The tour's stops, in order. */
export const TOUR_STEPS = ['search', 'pinned', 'sections', 'tools'] as const
export type TourStep = (typeof TOUR_STEPS)[number]

export const HINTS = ['side-panel', 'pin', 'zone-expand'] as const
export type HintId = (typeof HINTS)[number]

/** How often a need has to recur before its hint shows (popup opens a day, visits to one detail). */
export const REPEATS_FOR_HINT = 3

/** Visits remembered per instrument for the 釘選 hint; the least recent are dropped beyond this. */
export const MAX_VISITS_TRACKED = 30

export interface OnboardingState {
  tourDone: boolean
  /** Index into `TOUR_STEPS` to resume at. */
  tourStep: number
  /** Hints shown (or made pointless by the user doing the thing): never shown again. */
  hintsSeen: readonly string[]
}

export const NEW_ONBOARDING: OnboardingState = { tourDone: false, tourStep: 0, hintsSeen: [] }

/** A hint is offered only once the tour is over, and only once. */
export function canOfferHint(state: OnboardingState, hint: HintId): boolean {
  return state.tourDone && !state.hintsSeen.includes(hint)
}

export function markHintSeen(state: OnboardingState, hint: HintId): OnboardingState {
  return state.hintsSeen.includes(hint)
    ? state
    : { ...state, hintsSeen: [...state.hintsSeen, hint] }
}

/**
 * The stop to show at or after `from`; `null` once past the last. A stop whose target is not on
 * screen is skipped by the page, which moves on to the next one.
 */
export function tourStepFrom(from: number): number | null {
  const index = Math.max(0, Math.floor(from))
  return index < TOUR_STEPS.length ? index : null
}

export interface DailyCount {
  /** `YYYY-MM-DD`, Taipei. */
  day: string
  count: number
}

/** One more occurrence today; a new day starts over at 1. */
export function countToday(previous: DailyCount | null, day: string): DailyCount {
  return previous?.day === day ? { day, count: previous.count + 1 } : { day, count: 1 }
}

/**
 * One more visit to `id`. The most recent visit goes last, so trimming to `cap` drops the
 * instruments not opened for longest.
 */
export function recordVisit(
  visits: Readonly<Record<string, number>> | null,
  id: string,
  cap: number = MAX_VISITS_TRACKED,
): Record<string, number> {
  const entries = Object.entries(visits ?? {}).filter(([key]) => key !== id)
  entries.push([id, (visits?.[id] ?? 0) + 1])
  return Object.fromEntries(entries.slice(-cap))
}
