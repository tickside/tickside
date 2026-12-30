import { drawingOf, type Chart } from '@tickside/core/compute/patterns/patterns'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { ScreenPeriod } from '@tickside/core/compute/screening/needs'
import type { useUi } from '@/stores/ui'

import { mainTurns } from './drawing'
import { restoreChoice, spanNear } from './screen-choice'

/** 像這檔的, asked for on the page of the stock itself: its last `length` bars of `chart`. */
export interface Likeness {
  id: InstrumentId
  period: ScreenPeriod
  length: number
  chart: Chart
}

/** Has 選股 look for it when it is opened next; what it looked for before is one step back. */
export function askForLikeness(
  ui: Pick<ReturnType<typeof useUi>, 'state' | 'set'>,
  { id, period, length, chart }: Likeness,
) {
  const choice = restoreChoice(ui.state.value.screenShape)
  const span = spanNear(period, length)
  ui.set('screenPeriod', period)
  ui.set('screenShape', {
    ...choice,
    kind: 'like',
    like: {
      id,
      length: span,
      points: mainTurns(drawingOf(chart, span) ?? []),
      from: choice.kind === 'like' ? (choice.like?.from ?? 'pattern') : choice.kind,
    },
  })
}
