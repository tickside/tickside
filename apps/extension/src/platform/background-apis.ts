import { browser } from 'wxt/browser'

/**
 * Browser APIs the background worker uses: alarms, notifications, the toolbar badge and the side
 * panel. Wrapped here so the background logic stays testable with the fake browser.
 */

/** Creates a repeating alarm unless one with this name already exists. */
export async function ensureAlarm(name: string, periodInMinutes: number): Promise<void> {
  const existing = await browser.alarms.get(name)
  if (!existing || existing.periodInMinutes !== periodInMinutes) {
    await browser.alarms.create(name, { periodInMinutes, delayInMinutes: 0.1 })
  }
}

/**
 * Runs on browser start and on install or update. Chrome may clear alarms on either (its alarms
 * docs), and these events also wake a worker that has no alarm left to wake it (ADR 0009).
 */
export function onStartOrInstall(handler: () => void): void {
  browser.runtime.onStartup.addListener(handler)
  browser.runtime.onInstalled.addListener(() => handler())
}

export function onAlarm(name: string, handler: () => void): void {
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === name) handler()
  })
}

export async function notify(id: string, title: string, message: string): Promise<void> {
  await browser.notifications.create(id, {
    type: 'basic',
    iconUrl: browser.runtime.getURL('/icon/128.png'),
    title,
    message,
    priority: 2,
  })
}

export function onNotificationClicked(handler: (id: string) => void): void {
  browser.notifications.onClicked.addListener(handler)
}

export async function clearNotification(id: string): Promise<void> {
  await browser.notifications.clear(id)
}

export interface Badge {
  text: string
  /** CSS colour; the badge API does not understand oklch. */
  color: string
  title: string
}

export async function setBadge(badge: Badge): Promise<void> {
  await Promise.all([
    browser.action.setBadgeText({ text: badge.text }),
    browser.action.setBadgeBackgroundColor({ color: badge.color }),
    browser.action.setBadgeTextColor?.({ color: '#ffffff' }),
    browser.action.setTitle({ title: badge.title }),
  ])
}

/** Best effort: browsers may require a user gesture to open the side panel. */
export async function openSidePanel(): Promise<boolean> {
  try {
    const win = await browser.windows.getLastFocused()
    if (win.id === undefined) return false
    await browser.sidePanel.open({ windowId: win.id })
    return true
  } catch {
    return false
  }
}

/** The keyboard command that switches work mode (manifest `commands`, wxt.config.ts). */
export const WORK_MODE_COMMAND = 'toggle-work-mode'

export function onCommand(name: string, handler: () => void): void {
  browser.commands.onCommand.addListener((command) => {
    if (command === name) handler()
  })
}
