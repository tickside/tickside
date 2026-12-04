import { browser } from 'wxt/browser'

/** Version from the built manifest. */
export function extensionVersion(): string {
  return browser.runtime.getManifest().version
}
