import { defineConfig } from 'vitest/config';
import { createRequire } from 'node:module';

export default defineConfig({
  resolve: {
    alias: { '$:/plugins/linonetwo/tw-react/index.js': createRequire(import.meta.url).resolve('tw-react') },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    setupFiles: ['./vitest.setup.ts'],
  },
});
