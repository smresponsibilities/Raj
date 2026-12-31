import { existsSync } from 'node:fs';

import { defineConfig } from 'vite';

// Relative base so GitHub Pages subpath hosting (owner.github.io/Raj/) resolves
// every manifest-driven asset path prefixed with import.meta.env.BASE_URL.
export default defineConfig({
  base: './',
  define: { 'import.meta.env.R6_SCANS': JSON.stringify(existsSync('public/assets/polyhaven/manifest.json')) },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 3000,
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
});
