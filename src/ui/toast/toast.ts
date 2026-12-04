import { shallowRef } from 'vue'

export interface ToastAction {
  label: string
  run: () => void
}

export interface Toast {
  id: number
  message: string
  /** `warning` for limits and failures; `info` confirms something the user just did. */
  tone: 'info' | 'warning'
  action?: ToastAction
}

const INFO_MS = 3000
/** Long enough to reach for an undo. */
const ACTION_MS = 6000

const current = shallowRef<Toast | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined
let nextId = 1

/**
 * One app-wide toast at a time: a newer one replaces the older (the older one's undo is then
 * gone, which matches its having scrolled out of view). Rendered by ToastHost in App.vue.
 */
export function toast(
  message: string,
  options: { tone?: Toast['tone']; action?: ToastAction } = {},
): void {
  current.value = { id: nextId++, message, tone: options.tone ?? 'info', action: options.action }
  clearTimeout(timer)
  timer = setTimeout(dismissToast, options.action ? ACTION_MS : INFO_MS)
}

export function dismissToast(): void {
  clearTimeout(timer)
  current.value = null
}

export const currentToast = current
