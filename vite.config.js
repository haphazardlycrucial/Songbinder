import { defineConfig } from 'vite';

// `base: './'` keeps every path relative so the built folder can be dropped
// straight into an itch.io zip and served from a nested URL.
export default defineConfig({
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5173,
    // Hostnames the dev server will answer for (e.g. a cloud preview proxy).
    allowedHosts: [
      'fo41xyj9gm-3000.agent37.app',
      'pv-287e0a5e1801-agent37-8ade9713-dbcb-4be0-b7c3-dca4826d05c1.freebuff.site',
      '9nr10ycjjr-3000.agent37.app',
      'du69wqi7p8-3000.agent37.app',
      'pv-287e0a5e1801-agent37-77122500-b70b-4bde-ab75-88c86776f651.freebuff.site',
      'pv-287e0a5e1801-agent37-4699cfea-4905-4b9b-b26c-ba5a5376efac.freebuff.site',
    ],
  },
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1200,
  },
});
