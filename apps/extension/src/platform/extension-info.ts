import { browser } from 'wxt/browser'

/** Version from the built manifest, with its label (e.g. `0.1.0 試用版`) when it has one. */
export function extensionVersion(): string {
  const manifest = browser.runtime.getManifest()
  return manifest.version_name ?? manifest.version
}
