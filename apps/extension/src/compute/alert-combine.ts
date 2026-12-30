import type { AlertCondition } from '@/domain/alerts'

/**
 * Which conditions can share one alert. Apart from the metrics themselves (`alert-metrics.ts`): the
 * alerts store asks this on the first screen, and those bring all of core's features along.
 */

/** The metrics judged on chip data, which comes out after the close, and which of it. */
export const POST_CLOSE_METRICS = {
  'foreign-net': 'institutional',
  'trust-net': 'institutional',
  'foreign-streak': 'institutional',
  'trust-streak': 'institutional',
  'margin-change': 'margin',
} as const

/** Whether any of the conditions is judged on post-close data rather than the live quote. */
export const isPostClose = (conditions: readonly AlertCondition[]): boolean =>
  conditions.some(({ metric }) => Object.hasOwn(POST_CLOSE_METRICS, metric))

/**
 * Whether these conditions can share one alert. Post-close conditions are judged once a data day
 * without a quote, so a quote or K-line condition beside them would never hold: they only combine
 * with each other (docs/plans/alerts-v2.md C).
 */
export const canCombine = (conditions: readonly AlertCondition[]): boolean =>
  conditions.every((condition) => isPostClose([condition]) === isPostClose(conditions))
