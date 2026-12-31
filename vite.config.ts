import { defineConfig } from 'vite';

// Relative base: every asset path works from a GitHub Pages subfolder.
export default defineConfig({
  base: './',
  server: { port: 5173, strictPort: true },
  // One script: a dozen small ones would mean a dozen chances for a poor connection to stop the game.
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 900, rollupOptions: { output: { inlineDynamicImports: true } } },
});
