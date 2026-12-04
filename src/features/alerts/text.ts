import { METRICS, metricValue } from '@/compute/alert-metrics'
import type { Firing } from '@/compute/alerts'
import { describeCondition, describeValue, type ConditionFormat } from '@/compute/alert-templates'
import type { Alert, AlertCondition, GroupMembers } from '@/domain/alerts'
import { displayLabel } from '@/domain/directory'
import { isIndex, type InstrumentId } from '@/domain/instrument'
import { marketOf } from '@/domain/market'
import { change, changeRatio, type Quote } from '@/domain/quote'
import { formatChangeOf, formatPercent, formatPrice, formatPriceOf } from '@/ui/format'

/**
 * Words for alerts, shared by the pages and the background's notifications (pure TS: the
 * background imports this file directly, without Vue).
 */

const counts = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 })
const percentOf = (ratio: number) => `${Number((Math.abs(ratio) * 100).toFixed(2))}%`

/** Number formats for one instrument; without one, plain numbers and no volume unit. */
export function conditionFormat(id?: InstrumentId): ConditionFormat {
  const unit = id ? marketOf(id).volumeUnit : ''
  return {
    price: (value) => (id ? formatPriceOf(id, value) : formatPrice(value)),
    percent: percentOf,
    volume: (value) => `${counts.format(value)}${unit ? ` ${unit}` : ''}`,
  }
}

export function describeConditions(
  conditions: readonly AlertCondition[],
  id?: InstrumentId,
): string {
  const format = conditionFormat(id)
  return conditions.map((condition) => describeCondition(condition, format)).join('，且 ')
}

/** One instrument's format when every target shares a market, else plain numbers. */
export function formatTargetOf(
  alert: Alert,
  members: readonly InstrumentId[],
): InstrumentId | undefined {
  const [first] = members
  if (!first) return undefined
  if (alert.target.kind === 'instruments' && members.length === 1) return first
  const unit = marketOf(first).volumeUnit
  return members.every((id) => marketOf(id).volumeUnit === unit) ? first : undefined
}

export const REPEAT_LABELS: Record<Alert['repeat'], string> = {
  once: '只通知一次',
  daily: '每天最多一次',
  rearm: '每次重新成立',
}

export function repeatLabel(alert: Pick<Alert, 'repeat' | 'cooldownMinutes'>): string {
  return alert.repeat === 'rearm'
    ? `${REPEAT_LABELS.rearm}（間隔 ${alert.cooldownMinutes} 分鐘）`
    : REPEAT_LABELS[alert.repeat]
}

/** `台積電`, `台積電、鴻海`, `台積電等 5 檔`, `群組「半導體」`, `已刪除的群組`. */
export function targetLabel(
  alert: Pick<Alert, 'target'>,
  groups: readonly GroupMembers[],
  nameOf: (id: InstrumentId) => string,
): string {
  const { target } = alert
  if (target.kind === 'group') {
    const group = groups.find((g) => g.id === target.groupId)
    return group ? `群組「${group.name}」` : '已刪除的群組'
  }
  const names = target.ids.map(nameOf)
  if (names.length <= 2) return names.join('、')
  return `${names[0]}等 ${names.length} 檔`
}

/** `台積電 2330`, `台指期 近月`, `加權指數` (an index's code adds nothing). */
export function instrumentName(id: InstrumentId, sourceName?: string): string {
  const label = displayLabel(id, sourceName)
  return label.code && label.code !== label.name && !isIndex(id)
    ? `${label.name} ${label.code}`
    : label.name
}

const FLAG_WORDS: Record<string, [on: string, off: string]> = {
  'at-limit-up': ['在漲停', '不在漲停'],
  'at-limit-down': ['在跌停', '不在跌停'],
}

/**
 * The metric's current value for the editor's preview, e.g. `+1.25%`, `12,345 張`, `在漲停`.
 * `null` for metrics only the background can judge (they compare against earlier checks).
 */
export function previewValue(condition: AlertCondition, quote: Quote): string | null {
  const metric = METRICS.get(condition.metric)
  if (!metric || metric.needsHistory) return null
  const id = quote.id
  const value = metricValue(condition, { quote, history: [], now: Date.now() })
  if (value === null) return '—'
  if (typeof value === 'boolean') {
    const words = FLAG_WORDS[condition.metric]
    return words ? words[value ? 0 : 1] : value ? '是' : '否'
  }
  const format = conditionFormat(id)
  switch (condition.metric) {
    case 'price':
      return formatPriceOf(id, value)
    case 'change':
    case 'gap':
      return formatPercent(value)
    case 'volume':
    case 'limit-up-bid':
      return format.volume(value)
    default:
      return format.percent(value)
  }
}

/** `現價 912（−30，−3.18%）· 回落 3.10%`: the price always, plus each condition's own value. */
export function firingDetail(
  firing: Pick<Firing, 'alert' | 'instrumentId' | 'quote' | 'values'>,
): string {
  const { instrumentId: id, quote } = firing
  const format = conditionFormat(id)
  const price = `現價 ${formatPriceOf(id, quote.price)}（${formatChangeOf(id, change(quote), quote.prevClose)}，${formatPercent(changeRatio(quote))}）`
  const extras = firing.alert.conditions.flatMap((condition, i) => {
    const text = describeValue(condition, firing.values[i] ?? null, format)
    return text ? [text] : []
  })
  return [price, ...extras].join(' · ')
}
