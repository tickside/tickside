import type { ChartOptions, DeepPartial } from 'lightweight-charts'

import { resolveColor } from './colors'

/** Shared look for every chart; re-run on theme change. */
export function themedChartOptions(): DeepPartial<ChartOptions> {
  const grid = resolveColor('--chart-grid')
  const crosshair = resolveColor('--chart-crosshair')
  return {
    layout: {
      background: { color: 'transparent' },
      textColor: resolveColor('--chart-axis'),
      fontSize: 11,
      fontFamily: getComputedStyle(document.body).fontFamily,
      // Attribution is given on the detail page instead (lightweight-charts is Apache-2.0).
      attributionLogo: false,
      panes: {
        separatorColor: resolveColor('--border'),
        separatorHoverColor: resolveColor('--border-strong'),
      },
    },
    grid: { vertLines: { visible: false }, horzLines: { color: grid } },
    crosshair: {
      vertLine: { color: crosshair, labelBackgroundColor: crosshair },
      horzLine: { color: crosshair, labelBackgroundColor: crosshair },
    },
    rightPriceScale: { borderVisible: false },
    timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
  }
}
