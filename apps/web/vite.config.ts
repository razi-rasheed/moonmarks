import react from '@vitejs/plugin-react';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import browserslist from 'browserslist';
import { browserslistToTargets } from 'lightningcss';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    // MUST come before @vitejs/plugin-react.
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
  ],
  css: {
    transformer: 'lightningcss',
    lightningcss: {
      targets: browserslistToTargets(browserslist('>= 0.25%')),
      // CSS Modules config MUST live here under lightningcss — the top-level
      // css.modules key is a silent no-op with the lightningcss transformer.
      cssModules: {
        pattern: '[name]__[local]__[hash]',
        dashedIdents: false, // KEEP false so global token vars aren't rehashed.
      },
    },
  },
  build: { cssMinify: 'lightningcss' },
  server: {
    proxy: {
      // Same-origin /api in dev → local Worker (wrangler dev on :8787).
      '/api': { target: 'http://localhost:8787', changeOrigin: true },
    },
  },
});
