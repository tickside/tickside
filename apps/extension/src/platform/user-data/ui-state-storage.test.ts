import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { DEFAULT_UI_STATE, loadUiState, saveUiState } from './ui-state-storage'

describe('saveUiState', () => {
  beforeEach(() => fakeBrowser.reset())

  it('writes only what this page changed, keeping another page’s change to another field', async () => {
    // The side panel loaded the state; then the popup turned the Nasdaq offer down.
    const sidePanel = { ...DEFAULT_UI_STATE }
    await saveUiState(sidePanel)
    await saveUiState({ ...sidePanel, nasdaqPromptDismissed: true }, sidePanel)

    // The side panel switches group with its stale copy.
    await saveUiState({ ...sidePanel, activeGroupId: 'g2' }, sidePanel)

    const stored = await loadUiState()
    expect(stored.activeGroupId).toBe('g2')
    expect(stored.nasdaqPromptDismissed).toBe(true)
  })

  it('writes the whole state without a previous one (the first save)', async () => {
    await saveUiState({ ...DEFAULT_UI_STATE, section: 'market' })
    expect((await loadUiState()).section).toBe('market')
  })

  it('keeps the detail page’s tabs per kind of instrument', async () => {
    const detailLayout = {
      stock: { upper: 'chips', lower: 'news', subs: { chips: 'brokers' } },
      taiex: { upper: 'technical' },
    }
    await saveUiState({ ...DEFAULT_UI_STATE, detailLayout })
    expect((await loadUiState()).detailLayout).toEqual(detailLayout)
  })
})
