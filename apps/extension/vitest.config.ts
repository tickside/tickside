import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'
import { WxtVitest } from 'wxt/testing/vitest-plugin'

export default defineConfig({
  // `root`: tests run from the repository root (vitest.config.ts there lists this project).
  // `vue`: component tests (docs/architecture/frontend.md「元件測試」) import .vue files.
  plugins: [WxtVitest({ root: import.meta.dirname }), vue()],
  test: {
    name: 'extension',
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
})
