import type { InstrumentId } from '@tickside/core/domain/instrument'
import { isTaiwanSecurity } from '@tickside/core/domain/market-day'

// Which instruments the stock chips queries serve. Which detail pages show a 籌碼 tab is decided by
// `features/instrument-detail/layout.ts` (ADR 0017).

/** Taiwan stocks and ETFs: the securities TWSE / TPEx publish chips for. */
export const hasStockChips = (id: InstrumentId): boolean => isTaiwanSecurity(id)
