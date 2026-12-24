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

  it('keeps how many days of breadth each exchange was asked for', async () => {
    await saveUiState({ ...DEFAULT_UI_STATE, breadthDays: { tse: 180 } })
    expect((await loadUiState()).breadthDays).toEqual({ tse: 180 })
  })

  it('keeps 選股’s conditions and the days agreed to for them', async () => {
    const screen = {
      screenConditions: [{ feature: 'volume-surge', slots: { times: 3, days: 20 } }],
      screenDays: { tse: 250 },
    }
    await saveUiState({ ...DEFAULT_UI_STATE, ...screen })
    expect(await loadUiState()).toMatchObject(screen)
  })

  it('gives up only the 選股 conditions it cannot read, not everything else', async () => {
    await saveUiState({ ...DEFAULT_UI_STATE, section: 'rankings', screenDays: { tse: 60 } })
    const newer = [{ feature: 'foreign-buy-run', slots: { group: 'trust' } }]
    const { ui } = await fakeBrowser.storage.local.get<{ ui: object }>('ui')
    await fakeBrowser.storage.local.set({ ui: { ...ui, screenConditions: newer } })
    expect(await loadUiState()).toMatchObject({
      section: 'rankings',
      screenDays: { tse: 60 },
      screenConditions: null,
    })
  })

  it('keeps 帳務’s page and 已實現’s period', async () => {
    await saveUiState({
      ...DEFAULT_UI_STATE,
      holdingsPage: 'realized',
      realizedPeriod: 'c:2026-01-01:2026-06-30',
    })
    const stored = await loadUiState()
    expect(stored.holdingsPage).toBe('realized')
    expect(stored.realizedPeriod).toBe('c:2026-01-01:2026-06-30')
  })

  it('keeps the sorts of 庫存 and 已實現', async () => {
    await saveUiState({
      ...DEFAULT_UI_STATE,
      positionsSort: { column: 'day', direction: 'asc' },
      realizedSort: { column: 'code', direction: 'desc' },
    })
    const stored = await loadUiState()
    expect(stored.positionsSort).toEqual({ column: 'day', direction: 'asc' })
    expect(stored.realizedSort).toEqual({ column: 'code', direction: 'desc' })
  })

  it('loads a state saved before 帳務 had two pages, the rest intact', async () => {
    await fakeBrowser.storage.local.set({ ui: { v: 1, section: 'holdings', chartPeriod: 'w' } })
    const stored = await loadUiState()
    expect(stored).toEqual({ ...DEFAULT_UI_STATE, section: 'holdings', chartPeriod: 'w' })
    expect([stored.holdingsPage, stored.realizedPeriod]).toEqual([null, null])
    expect([stored.positionsSort, stored.realizedSort]).toEqual([null, null])
  })
})
