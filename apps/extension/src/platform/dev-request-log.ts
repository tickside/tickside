import { setRequestObserver } from '@tickside/core/data/http/request'

/** Dev builds log every upstream request so reload loops or runaway polling are visible. */
export function logRequestsInDev(): void {
  if (import.meta.env.DEV && import.meta.env.MODE !== 'test') {
    setRequestObserver((source, url) => console.debug(`[tickside] ${source} ${url}`))
  }
}
