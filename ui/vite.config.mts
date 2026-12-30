import { defineConfig } from 'vite';

/** The page asks Ollama through this address, so the browser never makes a request to another site. */
const ollama = { '/ollama': { target: process.env.OLLAMA_URL || 'http://localhost:11434', rewrite: (path: string) => path.replace(/^\/ollama/, '') } };

export default defineConfig({
  root: import.meta.dirname,
  // Relative paths, so the built page works from any folder.
  base: './',
  build: { outDir: '../dist', emptyOutDir: true },
  server: { proxy: ollama },
});
