/**
 * Chart indicator registry. Each entry declares where it is drawn (on the candles, or in a pane
 * of its own below them) and how to compute its series from bars; only the indicators the user
 * switched on are computed (docs/architecture/overview.md "按需取得、按需計算"). Adding an
 * indicator = a pure function in compute/indicators.ts + an entry here.
 */
import { bollinger, kd, macd, maDeduction, rsi, sma } from '@tickside/core/compute/indicators'
import type { Candle } from '@tickside/core/domain/candle'
import type { ChartPaneSetting } from '@/platform/user-data/settings-storage'
import type { ChartLine, ChartPane } from '@/ui/chart/CandleChart.vue'
import { formatCompact } from '@/ui/format'

export interface LegendLine extends ChartLine {
  label: string
  /**
   * Moving averages: the close that drops out of the window on the next bar (扣抵值). The
   * average rises tomorrow exactly when the next close beats it.
   */
  deduction?: number | null
}

interface IndicatorBase {
  id: string
  label: string
  compute: (bars: readonly Candle[]) => LegendLine[]
}

export interface OverlayIndicator extends IndicatorBase {
  placement: 'overlay'
}

export interface PaneIndicator extends IndicatorBase {
  placement: 'pane'
  range?: ChartPane['range']
  levels?: ChartPane['levels']
  /** Legend number format; two decimals by default. */
  format?: (value: number) => string
}

export type IndicatorDef = OverlayIndicator | PaneIndicator

const closesOf = (bars: readonly Candle[]) => bars.map((bar) => bar.close)

export const OVERLAYS: readonly OverlayIndicator[] = [
  {
    id: 'ma',
    label: '均線',
    placement: 'overlay',
    compute: (bars) => {
      const closes = closesOf(bars)
      return (
        [
          [5, '--series-1'],
          [10, '--series-2'],
          [20, '--series-3'],
          [60, '--series-4'],
        ] as const
      ).map(([period, color]) => ({
        id: `ma${period}`,
        label: `MA${period}`,
        color,
        values: sma(closes, period),
        deduction: maDeduction(closes, period),
      }))
    },
  },
  {
    id: 'bb',
    label: '布林通道',
    placement: 'overlay',
    compute: (bars) => {
      const { mid, upper, lower } = bollinger(closesOf(bars), 20, 2)
      return [
        { id: 'bb-upper', label: '上軌', color: '--series-6', values: upper },
        { id: 'bb-mid', label: '中軌', color: '--series-5', values: mid },
        { id: 'bb-lower', label: '下軌', color: '--series-6', values: lower },
      ]
    },
  },
]

export const PANES: readonly PaneIndicator[] = [
  {
    id: 'volume',
    label: '成交量',
    placement: 'pane',
    format: formatCompact,
    compute: (bars) => [
      {
        id: 'volume',
        label: '量',
        color: '--flat',
        kind: 'volume',
        values: bars.map((bar) => bar.volume),
      },
    ],
  },
  {
    id: 'kd',
    label: 'KD',
    placement: 'pane',
    range: { min: 0, max: 100 },
    levels: [20, 80],
    compute: (bars) => {
      const { k, d } = kd(
        bars.map((bar) => bar.high),
        bars.map((bar) => bar.low),
        closesOf(bars),
        9,
      )
      return [
        { id: 'k', label: 'K9', color: '--series-1', values: k },
        { id: 'd', label: 'D9', color: '--series-2', values: d },
      ]
    },
  },
  {
    id: 'macd',
    label: 'MACD',
    placement: 'pane',
    levels: [0],
    compute: (bars) => {
      const { dif, macd: signal, osc } = macd(closesOf(bars), 12, 26, 9)
      return [
        { id: 'osc', label: 'OSC', color: '--flat', values: osc, kind: 'histogram' },
        { id: 'dif', label: 'DIF', color: '--series-1', values: dif },
        { id: 'macd', label: 'MACD', color: '--series-2', values: signal },
      ]
    },
  },
  {
    id: 'rsi',
    label: 'RSI',
    placement: 'pane',
    range: { min: 0, max: 100 },
    levels: [30, 70],
    compute: (bars) => {
      const closes = closesOf(bars)
      return [
        { id: 'rsi6', label: 'RSI6', color: '--series-1', values: rsi(closes, 6) },
        { id: 'rsi12', label: 'RSI12', color: '--series-2', values: rsi(closes, 12) },
      ]
    },
  },
]

export const INDICATORS: readonly IndicatorDef[] = [...OVERLAYS, ...PANES]

/** Chart indicators shown by default: moving averages, with volume underneath. */
export const DEFAULT_OVERLAYS: readonly string[] = ['ma']
export const DEFAULT_PANES: readonly ChartPaneSetting[] = [{ id: 'volume', weight: 1 }]
/** Candles against a pane of weight 1: the price pane keeps most of the height. */
export const DEFAULT_MAIN_WEIGHT = 3
/** More would leave each pane too short to read in the popup. */
export const MAX_PANES = 3

export function resolveOverlays(ids: readonly string[] | null): OverlayIndicator[] {
  const selected = new Set(ids ?? DEFAULT_OVERLAYS)
  return OVERLAYS.filter((indicator) => selected.has(indicator.id))
}

export interface ResolvedPane {
  def: PaneIndicator
  weight: number
}

/** Stored layout → panes in order: unknown and duplicate ids dropped, at most MAX_PANES. */
export function resolvePanes(stored: readonly ChartPaneSetting[] | null): ResolvedPane[] {
  const seen = new Set<string>()
  return (stored ?? DEFAULT_PANES).flatMap(({ id, weight }) => {
    const def = PANES.find((pane) => pane.id === id)
    if (!def || seen.has(id) || seen.size >= MAX_PANES) return []
    seen.add(id)
    return [{ def, weight: weight > 0 ? weight : 1 }]
  })
}

const toSetting = (panes: readonly ResolvedPane[]): ChartPaneSetting[] =>
  panes.map(({ def, weight }) => ({ id: def.id, weight }))

/** Layout edits, all returning the value to store. */
export const paneLayout = {
  /** Adds a pane at the bottom (weight 1); no-op when present or full. */
  add(panes: readonly ResolvedPane[], id: string): ChartPaneSetting[] {
    const next = toSetting(panes)
    if (next.length >= MAX_PANES || next.some((pane) => pane.id === id)) return next
    return [...next, { id, weight: 1 }]
  },
  remove(panes: readonly ResolvedPane[], index: number): ChartPaneSetting[] {
    return toSetting(panes).filter((_, i) => i !== index)
  },
  /** Shows another indicator in the pane at `index`, keeping its height. */
  replace(panes: readonly ResolvedPane[], index: number, id: string): ChartPaneSetting[] {
    const next = toSetting(panes)
    if (next.some((pane) => pane.id === id) || !next[index]) return next
    next[index] = { id, weight: next[index].weight }
    return next
  },
  move(panes: readonly ResolvedPane[], index: number, step: -1 | 1): ChartPaneSetting[] {
    const next = toSetting(panes)
    const to = index + step
    if (to < 0 || to >= next.length) return next
    ;[next[index], next[to]] = [next[to]!, next[index]!]
    return next
  },
  /** New heights after a separator drag, in the same order. */
  reweigh(panes: readonly ResolvedPane[], weights: readonly number[]): ChartPaneSetting[] {
    return toSetting(panes).map((pane, i) => ({ ...pane, weight: weights[i] ?? pane.weight }))
  },
}
