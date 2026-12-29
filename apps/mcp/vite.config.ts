import { defineConfig } from 'vite'

// `dist/server.js` for `node`, and what npm publishes (ADR 0012, 0032). @tickside/core ships
// TypeScript source and is not on npm, so it is bundled; npm dependencies stay external.
export default defineConfig({
  build: {
    ssr: 'src/server.ts',
    outDir: 'dist',
    target: 'node22',
    emptyOutDir: true,
    rolldownOptions: { output: { entryFileNames: 'server.js' } },
  },
  ssr: { noExternal: ['@tickside/core'] },
})
