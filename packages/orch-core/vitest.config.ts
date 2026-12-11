import { defineConfig } from 'vitest/config';

export default defineConfig({
  // At most 4 workers whatever the machine: a full run used to spawn one per core on the user's desktop.
  test: { maxWorkers: 4, globals: true, environment: 'node', restoreMocks: true, include: ['src/**/*.test.ts', 'test/**/*.test.ts'] },
});
