import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const nodeModules = path.resolve(__dirname, '../../node_modules');
// The dsl-view checkout next to this repository (read only). The candidates are written for the dsl-ui that will adopt them,
// which is newer than the one installed here (DialogButton does not exist there yet).
const dslUi = path.resolve(__dirname, '../../../dsl-view/packages/dsl-ui/src');
if (!fs.existsSync(path.join(dslUi, 'index.ts'))) {
  throw new Error(`vitest.candidates.config: dsl-ui sources not found at ${dslUi}. Check out dsl-view next to this repository.`);
}

/** Runs the tests of the dsl-view candidates against the dsl-view sources. Not part of the default `vitest run`. */
export default defineConfig({
  plugins: [react()],
  resolve: {
    // One React for the tests and for the dsl-ui sources (two copies break hooks).
    dedupe: ['react', 'react-dom'],
    alias: [
      { find: /^react$/, replacement: path.join(nodeModules, 'react') },
      { find: /^react\/(.*)$/, replacement: path.join(nodeModules, 'react/$1') },
      { find: /^react-dom$/, replacement: path.join(nodeModules, 'react-dom') },
      { find: /^react-dom\/(.*)$/, replacement: path.join(nodeModules, 'react-dom/$1') },
      { find: '@wadeck-app/dsl-ui', replacement: path.join(dslUi, 'index.ts') },
      { find: '@dsl-ui', replacement: dslUi },
    ],
  },
  test: {
    name: 'candidates',
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
    // Radix (Tooltip of IconButton) is loaded from the dsl-view checkout: left external it would import that checkout's own React, a second copy, and every hook fails.
    server: { deps: { inline: [/@radix-ui/] } },
    include: ['src/dsl-view-candidates/useConfirmNotifyDialog.test.tsx', 'src/dsl-view-candidates/toastFlash.test.tsx', 'src/dsl-view-candidates/LogPane.test.tsx', 'src/dsl-view-candidates/stripAnsi.test.ts'],
  },
});
