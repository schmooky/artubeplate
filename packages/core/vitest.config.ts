import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The showcase's own phases are played headless by tests/showcase/gameplay.test.ts: they import the core
  // by its package name, which here is this source tree (one copy of every module).
  resolve: { alias: [{ find: /^@artubeplate\/core$/, replacement: fileURLToPath(new URL('./src/index.ts', import.meta.url)) }] },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 60_000,
  },
});
