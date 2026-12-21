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

const ICON_PATHS = {
  16: 'icon/16.png',
  32: 'icon/32.png',
  48: 'icon/48.png',
  128: 'icon/128.png',
}

/** Work mode's toolbar icon: a plain terminal prompt on grey, drawn here so it needs no asset. */
function promptIcon(size: number): ImageData {
  const canvas = new OffscreenCanvas(size, size)
  const context = canvas.getContext('2d')!
  context.fillStyle = '#3f3f46'
  context.fillRect(0, 0, size, size)
  context.strokeStyle = '#f4f4f5'
  context.lineWidth = Math.max(1.5, size / 10)
  context.lineCap = 'square'
  context.beginPath()
  context.moveTo(size * 0.22, size * 0.3)
  context.lineTo(size * 0.44, size * 0.5)
  context.lineTo(size * 0.22, size * 0.7)
  context.moveTo(size * 0.54, size * 0.72)
  context.lineTo(size * 0.8, size * 0.72)
  context.stroke()
  return context.getImageData(0, 0, size, size)
}

/** The toolbar icon: the prompt in work mode, else the manifest's. */
export async function setWorkIcon(working: boolean): Promise<void> {
  await browser.action.setIcon(
    working ? { imageData: { 16: promptIcon(16), 32: promptIcon(32) } } : { path: ICON_PATHS },
  )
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
