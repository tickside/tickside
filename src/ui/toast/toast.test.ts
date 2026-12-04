import { afterEach, describe, expect, it, vi } from 'vitest'

import { currentToast, dismissToast, toast } from './toast'

afterEach(() => {
  dismissToast()
  vi.useRealTimers()
})

describe('toast', () => {
  it('shows one toast at a time, the newest replacing the older', () => {
    toast('已加入「自選」', { action: { label: '復原', run: () => {} } })
    toast('每個群組最多 200 檔', { tone: 'warning' })
    expect(currentToast.value).toMatchObject({ message: '每個群組最多 200 檔', tone: 'warning' })
    expect(currentToast.value?.action).toBeUndefined()
  })

  it('stays longer when it offers an action', () => {
    vi.useFakeTimers()
    toast('a')
    vi.advanceTimersByTime(3000)
    expect(currentToast.value).toBeNull()
    toast('b', { action: { label: '復原', run: () => {} } })
    vi.advanceTimersByTime(3000)
    expect(currentToast.value?.message).toBe('b')
    vi.advanceTimersByTime(3000)
    expect(currentToast.value).toBeNull()
  })
})
