import type { ScreenCondition } from './screen-conditions'

/** What the page of all there are leaves for the page under it, and for the next time it opens. */

/** 調整 pressed: the page it goes back to opens this one. Taken once. */
let asked: ScreenCondition | null = null
export const askToAdjust = (condition: ScreenCondition) => void (asked = condition)
export function takeAdjusting() {
  const own = asked
  asked = null
  return own
}

/** The kind last looked at: several of one kind are often picked one after the other. */
let section: string | null = null
export const keepSection = (name: string) => void (section = name)
export const sectionLeft = () => section
