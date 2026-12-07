import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'wxt'

// Host permissions are the allowlist of upstream data sources (docs/research/data-sources.md).
// Adding a source means adding its host here and a row in that document.
const DATA_SOURCE_HOSTS = [
  'https://mis.twse.com.tw/*',
  'https://www.twse.com.tw/*',
  'https://openapi.twse.com.tw/*',
  'https://www.tpex.org.tw/*',
  'https://mis.taifex.com.tw/*',
  'https://openapi.taifex.com.tw/*',
  // Download pages (POST forms answering Big5 CSV): institutional history, TXO daily report.
  'https://www.taifex.com.tw/*',
  'https://tw.stock.yahoo.com/*',
  'https://opendata.tdcc.com.tw/*',
]

export default defineConfig({
  srcDir: 'src',
  // Builds stay in the repository's `.output/` (ADR 0012): Chrome derives an unpacked extension's
  // id from its folder's path, and the id keys `storage.sync`. Moving the folder would hand every
  // loaded copy (the dev profile included) a new id with empty watchlists and alerts.
  outDir: '../../.output',
  modules: ['@wxt-dev/module-vue'],
  imports: false,
  manifest: {
    name: 'tickside',
    description: '台股看盤：即時報價、K 線、籌碼，常駐瀏覽器側邊欄',
    permissions: ['storage', 'alarms', 'notifications', 'sidePanel'],
    host_permissions: DATA_SOURCE_HOSTS,
    // Sources only an optional feature needs, asked for when the user turns it on (ADR 0014):
    // TDCC's query form, for the full shareholding distribution history.
    optional_host_permissions: ['https://www.tdcc.com.tw/*'],
    action: { default_title: 'tickside' },
  },
  // `pnpm dev` browser: a persistent profile so extension storage (watchlists, settings) survives
  // restarts. Lives under .wxt/ (git-ignored); delete the folder for a clean profile.
  webExt: {
    chromiumArgs: ['--user-data-dir=./.wxt/chrome-data'],
  },
  vite: () => ({
    plugins: [tailwindcss()],
    // `pnpm analyze` builds with source maps to attribute bundle bytes to packages.
    build: { sourcemap: process.env.ANALYZE === '1' },
  }),
})
