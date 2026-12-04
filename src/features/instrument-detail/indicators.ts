/**
 * Chart indicator registry. Each entry declares where it is drawn (on the candles or in the pane
 * below) and how to compute its series from bars; only the indicators the user switched on are
 * computed (docs/architecture/overview.md "按需取得、按需計算"). Adding an indicator = a pure
 * function in compute/indicators.ts + an entry here.
 */
import { bollinger, kd, macd, maDeduction, rsi, sma } from '@/compute/indicators'
import type { Candle } from '@/domain/candle'
import type { ChartLine, ChartPane } from '@/ui/chart/CandleChart.vue'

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
}

export type IndicatorDef = OverlayIndicator | PaneIndicator

const closesOf = (bars: readonly Candle[]) => bars.map((bar) => bar.close)

export const INDICATORS: readonly IndicatorDef[] = [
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

export const OVERLAYS = INDICATORS.filter((i): i is OverlayIndicator => i.placement === 'overlay')
export const PANES = INDICATORS.filter((i): i is PaneIndicator => i.placement === 'pane')

/** Chart indicators shown by default: moving averages, no sub-chart. */
export const DEFAULT_OVERLAYS: readonly string[] = ['ma']

export function resolveOverlays(ids: readonly string[] | null): OverlayIndicator[] {
  const selected = new Set(ids ?? DEFAULT_OVERLAYS)
  return OVERLAYS.filter((indicator) => selected.has(indicator.id))
}

export function resolvePane(id: string | null): PaneIndicator | null {
  return PANES.find((indicator) => indicator.id === id) ?? null
}
