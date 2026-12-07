import { defineConfig } from 'vite'

// One self-contained `dist/server.js` for `node` (ADR 0012). @tickside/core ships TypeScript
// source, so it is bundled; npm dependencies stay external and load from node_modules.
export default defineConfig({
  build: {
    ssr: 'src/server.ts',
    outDir: 'dist',
    target: 'node24',
    emptyOutDir: true,
    rolldownOptions: { output: { entryFileNames: 'server.js' } },
  },
  ssr: { noExternal: ['@tickside/core'] },
})
