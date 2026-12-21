import type { Badge } from '@/platform/background-apis'

import { displayedBadge } from './badge'

/** Runs jobs one after another; a failed job does not stop the ones queued after it. */
function serial() {
  let tail: Promise<unknown> = Promise.resolve()
  return <T>(job: () => Promise<T>): Promise<T> => {
    const run = tail.then(job)
    tail = run.catch(() => undefined)
    return run
  }
}

export interface BadgeDisplayDeps {
  loadWorkMode: () => Promise<boolean>
  /** The last badge a tick built (background state), shown again when work mode changes. */
  loadLastBadge: () => Promise<Badge | null>
  setBadge: (badge: Badge) => Promise<void>
}

/**
 * Every write to the toolbar badge, in one queue, each reading work mode just before it writes:
 * a tick's badge built while work mode was off cannot land after the switch that blanked it.
 */
export function createBadgeDisplay(deps: BadgeDisplayDeps) {
  const queue = serial()
  const write = async (badge: Badge) =>
    deps.setBadge(displayedBadge(badge, await deps.loadWorkMode()))
  return {
    /** A tick's new badge. */
    show: (badge: Badge) => queue(() => write(badge)),
    /** The last badge again, as work mode now wants it (start-up, a work-mode switch). */
    showLast: () =>
      queue(async () => {
        const badge = await deps.loadLastBadge()
        if (badge) await write(badge)
      }),
  }
}

/**
 * Switches work mode, one switch at a time: two quick presses of the shortcut read and write in
 * turn rather than both reading the same value.
 */
export function createWorkModeToggle(
  load: () => Promise<boolean>,
  save: (workMode: boolean) => Promise<void>,
) {
  const queue = serial()
  return () => queue(async () => save(!(await load())))
}
