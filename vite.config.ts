/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

// Relative base: the same build works on GitHub Pages (/<repo>/), Vercel (/) and Capacitor (file/webview).
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 4096,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
