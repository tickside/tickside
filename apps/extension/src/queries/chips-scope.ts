import {
  isIndex,
  parseInstrumentId,
  TAIEX,
  TPEX_INDEX,
  TX_NEAR,
  type InstrumentId,
} from '@tickside/core/domain/instrument'

// Which detail pages get a 籌碼 tab. Kept apart from the chips queries so the detail page can decide
// without pulling the sources into its chunk: the tab's code loads only when the tab opens.

/** Taiwan stocks and ETFs: the securities TWSE / TPEx publish chips for. */
export function hasStockChips(id: InstrumentId): boolean {
  const { venue } = parseInstrumentId(id)
  return (venue === 'tse' || venue === 'otc') && !isIndex(id)
}

/** TAIEX and its near-month futures show the market's positioning instead. */
export function hasMarketChips(id: InstrumentId): boolean {
  return id === TAIEX || id === TX_NEAR
}

/** The TPEx index shows TPEx's institutional totals (no futures or options trade on it). */
export function hasTpexChips(id: InstrumentId): boolean {
  return id === TPEX_INDEX
}
