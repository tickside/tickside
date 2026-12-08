import { isIndex, parseInstrumentId, type InstrumentId } from '@tickside/core/domain/instrument'

// Which instruments the stock chips queries serve. Which detail pages show a 籌碼 tab is decided by
// `features/instrument-detail/layout.ts` (ADR 0017).

/** Taiwan stocks and ETFs: the securities TWSE / TPEx publish chips for. */
export function hasStockChips(id: InstrumentId): boolean {
  const { venue } = parseInstrumentId(id)
  return (venue === 'tse' || venue === 'otc') && !isIndex(id)
}
