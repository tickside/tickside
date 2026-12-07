import { readonly, shallowRef, type DeepReadonly, type ShallowRef } from 'vue'

export interface PersistedStateOptions<T> {
  load: () => Promise<T>
  /** Receives what storage currently holds as `previous`, so it can write only the difference. */
  save: (next: T, previous: T) => Promise<void>
  /** Change notifications from other pages or devices. */
  subscribe?: (onExternalChange: () => void) => () => void
  /** Coalescing window for writes; `chrome.storage.sync` allows 120 writes per minute. */
  delayMs?: number
}

export interface PersistedState<T> {
  /** `undefined` until the first load finishes. */
  state: Readonly<ShallowRef<DeepReadonly<T> | undefined>>
  ready: Promise<void>
  /** Applies `change` immediately in memory and schedules a write. No-op when it returns the same value. */
  update: (change: (current: T) => T) => void
  /** Writes pending changes now (also runs when the page is hidden, e.g. the popup closes). */
  flush: () => Promise<void>
}

/**
 * Reactive state backed by extension storage: optimistic in-memory updates, coalesced writes, and
 * reloads on external changes. External changes that arrive while local edits are unsaved are
 * deferred until the write finishes, so a stale notification never overwrites a newer local edit.
 * Concurrent edits on two devices resolve as last-writer-wins per stored item.
 */
export function createPersistedState<T>(options: PersistedStateOptions<T>): PersistedState<T> {
  const { load, save, subscribe, delayMs = 300 } = options
  const state = shallowRef<T>()
  let persisted: T | undefined
  let timer: ReturnType<typeof setTimeout> | null = null
  let writing: Promise<void> | null = null
  let externalChangePending = false

  const dirty = () => timer !== null || writing !== null

  const adopt = (value: T) => {
    persisted = value
    if (JSON.stringify(value) !== JSON.stringify(state.value)) state.value = value
  }

  const reload = async () => {
    const value = await load()
    if (dirty()) externalChangePending = true
    else adopt(value)
  }

  const flush = async () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    if (state.value === undefined || persisted === undefined || state.value === persisted) return
    const next = state.value
    const previous = persisted
    persisted = next
    writing = save(next, previous).catch((error: unknown) => {
      console.error('[tickside] failed to persist state', error)
    })
    await writing
    writing = null
    if (externalChangePending && !dirty()) {
      externalChangePending = false
      await reload()
    }
  }

  const ready = load().then(adopt)
  subscribe?.(() => {
    if (dirty()) externalChangePending = true
    else void reload()
  })
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void flush()
    })
  }

  return {
    state: readonly(state) as PersistedState<T>['state'],
    ready,
    update(change) {
      if (state.value === undefined) throw new Error('State not loaded yet')
      const next = change(state.value)
      if (next === state.value) return
      state.value = next
      if (timer !== null) clearTimeout(timer)
      timer = setTimeout(() => void flush(), delayMs)
    },
    flush,
  }
}
