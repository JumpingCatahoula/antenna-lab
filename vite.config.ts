import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  worker: { format: 'es' },
  server: { port: 5183 },
  test: { include: ['tests/**/*.test.ts'] },
} as any);
