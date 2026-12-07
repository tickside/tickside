import { defineConfig } from 'vitest/config'

// One test run over the workspace (ADR 0012). `pnpm test` runs core, extension and mcp;
// `pnpm test:live` runs core-live, which hits real upstreams to detect contract drift.
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'core',
          root: './packages/core',
          include: ['src/**/*.test.ts'],
          exclude: ['src/**/*.live.test.ts'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'core-live',
          root: './packages/core',
          include: ['src/**/*.live.test.ts'],
          environment: 'node',
          testTimeout: 30_000,
        },
      },
      './apps/extension',
      {
        test: {
          name: 'mcp',
          root: './apps/mcp',
          include: ['src/**/*.test.ts'],
          environment: 'node',
        },
      },
    ],
  },
})
