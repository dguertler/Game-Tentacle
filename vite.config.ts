/// <reference types="vitest/config" />
import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';

/** Kurzer Commit des Builds (Vercel setzt VERCEL_GIT_COMMIT_SHA, lokal fragt git). */
function buildCommit(): string {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA;
  if (sha) return sha.slice(0, 7);
  try {
    return execSync('git rev-parse --short=7 HEAD').toString().trim();
  } catch {
    return 'dev';
  }
}

// Relative base: the same build works on GitHub Pages (/<repo>/), Vercel (/) and Capacitor (file/webview).
export default defineConfig({
  base: './',
  define: {
    __BUILD__: JSON.stringify(`${buildCommit()} · ${new Date().toISOString().slice(0, 10)}`),
  },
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
