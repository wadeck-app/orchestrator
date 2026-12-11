import { defineConfig } from 'vitest/config';

export default defineConfig({
  // At most 4 workers whatever the machine: without a config vitest spawns one per core on the user's desktop.
  test: { maxWorkers: 4 },
});
