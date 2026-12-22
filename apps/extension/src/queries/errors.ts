import { isSourceError } from '@tickside/core/data/http/errors'

const SOURCE_NAMES: Record<string, string> = {
  mis: '證交所即時報價',
  yahoo: 'Yahoo 股市',
  twse: '證交所',
  tpex: '櫃買中心',
  taifex: '期交所',
  tdcc: '集保',
  cmoney: 'CMoney',
}

const timeFormat = new Intl.DateTimeFormat('zh-TW', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/**
 * One line saying what failed and what the screen shows instead, e.g.
 * `Yahoo 股市沒有回應 · 畫面是 15:31 的資料`. `lastSuccessAt` is 0 / undefined when nothing
 * was ever loaded.
 */
export function describeFailure(error: unknown, lastSuccessAt?: number): string {
  let what = '連線失敗'
  if (error instanceof DOMException) {
    // IndexedDB (platform/market-days-db.ts): a full disk, a database the browser cannot open.
    what = '這台電腦存的資料暫時讀寫不了'
  } else if (isSourceError(error)) {
    const name = SOURCE_NAMES[error.source] ?? error.source
    what =
      // The source is up but does not know the instrument, e.g. one delisted today that the
      // securities list (a trading day behind) still has (data-sources §4 STOCK_DAY_ALL).
      error.details.reason === 'unknown-instrument'
        ? `${name}查不到這檔，可能已下市或暫停交易`
        : error.kind === 'network' || error.kind === 'timeout'
          ? `${name}沒有回應`
          : error.kind === 'schema' || error.kind === 'parse'
            ? `${name}的資料暫時讀不到（對方網站可能改版了）`
            : `${name}暫時有問題`
  }
  return lastSuccessAt ? `${what} · 畫面是 ${timeFormat.format(lastSuccessAt)} 的資料` : what
}
