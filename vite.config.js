import { defineConfig } from 'vite';

// `base: './'` keeps every path relative so the built folder can be dropped
// straight into an itch.io zip and served from a nested URL.
export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 5173 },
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1200,
  },
});
