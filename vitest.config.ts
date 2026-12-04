import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'
import { WxtVitest } from 'wxt/testing/vitest-plugin'

export default defineConfig({
  // `vue`: component tests (docs/architecture/frontend.md「元件測試」) import .vue files.
  plugins: [WxtVitest(), vue()],
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts'],
          exclude: ['src/**/*.live.test.ts'],
          environment: 'node',
        },
      },
      {
        // Hits real upstreams to detect contract drift. Network-dependent; not part of `verify`.
        extends: true,
        test: {
          name: 'live',
          include: ['src/**/*.live.test.ts'],
          environment: 'node',
          testTimeout: 30_000,
        },
      },
    ],
  },
})
