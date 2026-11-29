import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const nodeModules = path.resolve(__dirname, '../../node_modules');
// The dsl-view checkout next to this repository (read only). The candidates are patched copies of dsl-ui files and run against its sources.
const dslUi = path.resolve(__dirname, '../../../dsl-view/packages/dsl-ui/src');
const displayDir = path.join(dslUi, 'components/display');
const candidatesDir = path.join(__dirname, 'src/dsl-view-candidates');
if (!fs.existsSync(path.join(dslUi, 'index.ts'))) {
  throw new Error(`vitest.candidates.config: dsl-ui sources not found at ${dslUi}. Check out dsl-view next to this repository.`);
}

/** Runs the tests of the dsl-view candidates against the dsl-view sources. Not part of the default `vitest run`. */
export default defineConfig({
  plugins: [
    react(),
    {
      // The candidates are copies of files of components/display and keep their relative imports (so that LogPane.patch applies as it is):
      // a relative import is resolved from components/display of the dsl-view checkout.
      name: 'candidates-relative-imports',
      enforce: 'pre',
      resolveId(id, importer) {
        if (!importer || !id.startsWith('../') || path.resolve(path.dirname(importer)) !== candidatesDir) {
          return;
        }
        const target = path.resolve(displayDir, id);
        for (const candidate of [target, target.replace(/\.js$/, '.tsx'), target.replace(/\.js$/, '.ts')]) {
          if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
            return candidate;
          }
        }
        throw new Error(`vitest.candidates.config: ${id} imported by ${importer} not found under ${displayDir}.`);
      },
    },
  ],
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
    include: ['src/dsl-view-candidates/LogPane.test.tsx', 'src/dsl-view-candidates/linkifyLine.test.tsx'],
  },
});
