import { browser } from 'wxt/browser'

/** Version from the built manifest, or its `version_name` label when it has one. */
export function extensionVersion(): string {
  const manifest = browser.runtime.getManifest()
  return manifest.version_name ?? manifest.version
}
