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
  if (isSourceError(error)) {
    const name = SOURCE_NAMES[error.source] ?? error.source
    what =
      error.kind === 'network' || error.kind === 'timeout'
        ? `${name}沒有回應`
        : error.kind === 'schema' || error.kind === 'parse'
          ? `${name}的資料格式變了`
          : `${name}回應錯誤`
  }
  return lastSuccessAt ? `${what} · 畫面是 ${timeFormat.format(lastSuccessAt)} 的資料` : what
}
