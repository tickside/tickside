import { computed } from 'vue'

import type { Strictness } from '@tickside/core/compute/patterns/trend-lines'
import type { RankingMarket } from '@tickside/core/domain/ranking'
import { SCREEN_PERIODS, type ScreenPeriod } from '@tickside/core/compute/screening/needs'
import { useUi } from '@/stores/ui'

import {
  DEFAULT_CHOICE,
  DEFAULT_CONDITIONS,
  oneOf,
  restoreChoice,
  SORTS,
  STAGES,
  STRICTNESSES,
  VIEWS,
  type Choice,
  type Sort,
  type StageChoice,
} from './screen-choice'
import { restore, type ScreenCondition } from './screen-conditions'

const ALL: readonly string[] = []
const field = <T>(get: () => T, set: (value: T) => void) => computed({ get, set })

/**
 * What 選股 was last left at, kept on this device. Each is its own computed over a field that
 * keeps its identity, so that changing one judges only what depends on it again (`useScreen`).
 */
export function useScreenState() {
  const ui = useUi()
  const stored = computed(() => ui.state.value.screenShape)
  const conditions = computed(() => ui.state.value.screenConditions)
  return {
    ready: ui.ready,
    choice: field<Choice>(
      () => restoreChoice(stored.value),
      (next) => ui.set('screenShape', next),
    ),
    conditions: field<readonly ScreenCondition[]>(
      () => restore(conditions.value ?? DEFAULT_CONDITIONS),
      (next) => {
        // Conditions without a shape are taken for those of 排行's old 選股 on the next load.
        ui.set('screenShape', stored.value ?? DEFAULT_CHOICE)
        ui.set('screenConditions', next)
      },
    ),
    // Shared with 排行 and 類股.
    market: field<RankingMarket>(
      () => oneOf(['tse', 'otc', 'all'] as const, ui.state.value.twMarket, 'tse'),
      (next) => ui.set('twMarket', next),
    ),
    strictness: field<Strictness>(
      () => oneOf(STRICTNESSES, ui.state.value.screenStrictness, 'normal'),
      (next) => ui.set('screenStrictness', next),
    ),
    /** Kept while a shape without stages is looked for, as the strictness is. */
    stage: field<StageChoice>(
      () => oneOf(STAGES, ui.state.value.screenStage, 'all'),
      (next) => ui.set('screenStage', next === 'all' ? null : next),
    ),
    period: field<ScreenPeriod>(
      () => oneOf(SCREEN_PERIODS, ui.state.value.screenPeriod, 'd'),
      (next) => ui.set('screenPeriod', next),
    ),
    /** Any of these; none: all. */
    industries: field<readonly string[]>(
      () => ui.state.value.screenIndustries ?? ALL,
      (next) => ui.set('screenIndustries', next),
    ),
    sort: field<Sort>(
      () => oneOf(SORTS, ui.state.value.screenSort, 'alike'),
      (next) => ui.set('screenSort', next),
    ),
    view: field<(typeof VIEWS)[number]>(
      () => oneOf(VIEWS, ui.state.value.screenView, 'list'),
      (next) => ui.set('screenView', next),
    ),
    settingsHeight: field<number | null>(
      () => ui.state.value.screenSettingsHeight,
      (next) => ui.set('screenSettingsHeight', next),
    ),
  }
}
