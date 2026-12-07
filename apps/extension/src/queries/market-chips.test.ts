import { describe, expect, it } from 'vitest'

import { normalizeInstitutionalTotals } from '@tickside/core/data/sources/twse/institutional-totals'
import { normalizePutCallRatio } from '@tickside/core/data/sources/taifex/put-call-ratio'

import bfi82u from '../../../../packages/core/tests/fixtures/twse/bfi82u-latest.json'
import putCall from '../../../../packages/core/tests/fixtures/taifex/put-call-ratio.json'
import { institutionalGroups, putCallView } from './market-chips'

describe('institutionalGroups', () => {
  it('folds BFI82U into three groups that add up to its own total (外資自營商 counted once)', () => {
    const totals = normalizeInstitutionalTotals(bfi82u)
    if (!totals) throw new Error('fixture has no data')
    const groups = institutionalGroups(totals)
    const sum = groups.foreign.net + groups.trust.net + groups.dealer.net
    expect(sum).toBe(totals.total.net)
    expect(groups.foreign.buy + groups.trust.buy + groups.dealer.buy).toBe(totals.total.buy)
    expect(groups.foreign).toEqual(totals.foreign)
    expect(groups.dealer.net).toBe(totals.dealerSelf.net + totals.dealerHedge.net)
  })
})

describe('putCallView', () => {
  it('takes the latest trading day and the one before it', () => {
    const ratios = normalizePutCallRatio(putCall)
    const view = putCallView(ratios)
    expect(view?.latest.date).toBe(ratios.at(-1)?.date)
    expect(view?.previous?.date).toBe(ratios.at(-2)?.date)
    expect(view!.previous!.date < view!.latest.date).toBe(true)
  })

  it('has no previous day with a single row and no view without rows', () => {
    const ratios = normalizePutCallRatio(putCall).slice(-1)
    expect(putCallView(ratios)?.previous).toBeNull()
    expect(putCallView([])).toBeNull()
  })
})
