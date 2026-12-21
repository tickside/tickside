import { computed, effectScope, ref, watch, type ComputedRef } from 'vue'

import { DEFAULT_SETTINGS, useSettings } from '@/stores/settings'
import { useUi } from '@/stores/ui'

import { formatMoney, formatSignedMoney, sharesText } from './holdings-view'

/** What a masked amount or share count shows. */
export const MONEY_MASK = '••••'

/**
 * Shown in work mode for this session only: switching work mode on masks again, and so does
 * opening the popup anew.
 */
const revealedAtWork = ref(false)
let masking: ComputedRef<boolean> | undefined

/**
 * Work mode, followed once for the page rather than per component: the reset must run when work
 * mode comes back on while no 帳務 screen is mounted (a component's watcher stops with it).
 */
function followWorkMode(): ComputedRef<boolean> {
  if (masking) return masking
  const settings = useSettings()
  const followed = effectScope(true).run(() => {
    const on = computed(() => {
      const { workMode, workMaskAmounts } = settings.settings.value ?? DEFAULT_SETTINGS
      return workMode && workMaskAmounts
    })
    watch(on, (value) => {
      if (value) revealedAtWork.value = false
    })
    return on
  })
  if (!followed) throw new Error('effect scope did not run')
  masking = followed
  return followed
}

/**
 * The formatters of 帳務 for what a position is worth: money amounts and share counts (with a
 * price, a count gives the amount away). Masked when the user hides the amounts (the eye button):
 *
 * - outside work mode, by choice, remembered on this device (`amountsHidden`, UI state);
 * - in work mode (settings.workMode, with workMaskAmounts), always at first, whatever that
 *   choice; the eye shows them for the session.
 *
 * Ratios and prices are never masked: they say how a position does, not how much it holds. The
 * formatters read the mask when called, so templates and computeds that call them follow it.
 */
export function useMoney() {
  const ui = useUi()
  const working = followWorkMode()
  const masked = computed(() =>
    working.value ? !revealedAtWork.value : ui.state.value.amountsHidden,
  )
  function toggleMasked() {
    if (working.value) revealedAtWork.value = !revealedAtWork.value
    else ui.set('amountsHidden', !ui.state.value.amountsHidden)
  }
  const mask =
    <T extends unknown[]>(format: (value: number | null | undefined, ...rest: T) => string) =>
    (value: number | null | undefined, ...rest: T) =>
      masked.value && value != null ? MONEY_MASK : format(value, ...rest)
  return {
    workMode: working,
    masked,
    toggleMasked,
    formatMoney: mask(formatMoney),
    formatSignedMoney: mask(formatSignedMoney),
    /** `1 張 500 股`, as `sharesText`. */
    sharesText: (shares: number) => (masked.value ? MONEY_MASK : sharesText(shares)),
    /** A bare count, `1,500` (the caller writes 股). */
    shareCount: (shares: number) => (masked.value ? MONEY_MASK : shares.toLocaleString('en-US')),
  }
}
