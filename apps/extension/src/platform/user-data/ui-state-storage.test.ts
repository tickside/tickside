import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import {
  DEFAULT_UI_STATE,
  loadUiState,
  saveUiState,
  type StoredCondition,
} from './ui-state-storage'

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

  it('keeps what 選股 was looking for and how it was shown', async () => {
    const line = [
      [0, 1],
      [0.5, 0.1],
      [1, 0.8],
    ]
    const screen = {
      screenConditions: [
        { feature: 'volume-surge', slots: { times: 3, days: 20 } },
        { feature: 'above-ma', slots: { days: 20 }, bonus: true },
      ] as StoredCondition[],
      screenShape: {
        kind: 'like',
        pattern: 'v-bottom',
        points: line,
        snapped: true,
        like: { id: 'tse:2330', length: 60, points: line, from: 'drawing' },
      },
      screenStrictness: 'strict',
      screenStage: 'near-up',
      screenPeriod: 'w',
      screenIndustries: ['半導體業', '光電業'],
      screenSort: 'rise',
      screenView: 'chart',
      screenSettingsHeight: 220,
    }
    await saveUiState({ ...DEFAULT_UI_STATE, ...screen })
    expect(await loadUiState()).toMatchObject(screen)
  })

  it('gives up only the 選股 fields it cannot read, not everything else', async () => {
    await saveUiState({ ...DEFAULT_UI_STATE, section: 'screen', screenIndustries: ['航運業'] })
    const { ui } = await fakeBrowser.storage.local.get<{ ui: object }>('ui')
    await fakeBrowser.storage.local.set({
      ui: {
        ...ui,
        screenConditions: [{ feature: 'foreign-buy-run', slots: { group: 'trust' } }],
        screenShape: { kind: 'drawing', pattern: 7, points: 'M0 0', like: { id: 'tse:2330' } },
        screenPeriod: { unit: 'm', every: 5 },
      },
    })
    expect(await loadUiState()).toMatchObject({
      section: 'screen',
      screenIndustries: ['航運業'],
      screenConditions: null,
      screenShape: { kind: 'drawing', pattern: null, points: null, snapped: false, like: null },
      screenPeriod: null,
    })
  })

  it('takes a condition for a must when what it says of that cannot be read', async () => {
    const screenShape = { kind: 'any', pattern: null, points: null, snapped: false, like: null }
    await saveUiState({ ...DEFAULT_UI_STATE, screenShape })
    const { ui } = await fakeBrowser.storage.local.get<{ ui: object }>('ui')
    const slots = { days: 20 }
    await fakeBrowser.storage.local.set({
      ui: { ...ui, screenConditions: [{ feature: 'above-ma', slots, bonus: 'yes' }] },
    })
    const [only] = (await loadUiState()).screenConditions ?? []
    expect(only).toMatchObject({ feature: 'above-ma', slots })
    expect(only!.bonus).toBeUndefined()
  })

  it('takes who left 排行 on 選股 to the section it became, which starts afresh', async () => {
    const old = {
      v: 1,
      section: 'rankings',
      rankingKind: 'screen',
      screenConditions: [{ feature: 'above-ma', slots: { days: 20 } }],
      screenDays: { tse: 60 },
    }
    await fakeBrowser.storage.local.set({ ui: old })
    const moved = await loadUiState()
    expect(moved).toMatchObject({
      section: 'screen',
      rankingKind: null,
      screenConditions: null,
    })
    // Elsewhere at the time: only the kind that is gone is forgotten.
    await fakeBrowser.storage.local.set({ ui: { ...old, section: 'holdings' } })
    expect(await loadUiState()).toMatchObject({ section: 'holdings', rankingKind: null })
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
