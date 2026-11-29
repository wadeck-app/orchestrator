import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { configDefaults, defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const nodeModules = path.resolve(__dirname, '../../node_modules');

/*
 * Two suites with different needs, hence two projects:
 *  - ui:  the React components, hooks and helpers under src/. jsdom, and dsl-ui / dsl-renderer resolved from source.
 *  - lib: the DSL adapter under test/. Plain Node (esbuild, which `app-core-cli package` runs, refuses to start in
 *         jsdom), and one global setup that packages the module once for all of them.
 */
export default defineConfig({
  test: {
    projects: [
      {
        root: __dirname,
        plugins: [
          react(),
          {
            name: 'resolve-js-to-ts',
            enforce: 'pre',
            resolveId(id, importer) {
              if (!importer || !id.endsWith('.js')) {
                return;
              }
              const abs = path.resolve(path.dirname(importer), id);
              const tsx = abs.replace(/\.js$/, '.tsx');
              const ts  = abs.replace(/\.js$/, '.ts');
              if (fs.existsSync(tsx)) {
                return tsx;
              }
              if (fs.existsSync(ts))  {
                return ts;
              }
            },
          },
        ],
        resolve: {
          alias: [
            { find: '@wadeck-app/dsl-renderer', replacement: path.join(nodeModules, '@wadeck-app/dsl-renderer/src/index.ts') },
            { find: '@wadeck-app/dsl-ui',       replacement: path.join(nodeModules, '@wadeck-app/dsl-ui/src/index.ts') },
            // Resolving dsl-ui from source means its own internal @dsl-ui/* imports must resolve
            // too: that alias only exists inside dsl-ui's build, so without it every test file
            // that reaches a dsl-ui control (ChipButton -> @dsl-ui/utils/chipColors.js) fails to
            // load. Must come after the package alias so the longer prefix is not shadowed.
            { find: '@dsl-ui',                  replacement: path.join(nodeModules, '@wadeck-app/dsl-ui/src') },
          ],
        },
        test: {
          name: 'ui',
          environment: 'jsdom',
          globals: true,
          setupFiles: ['./src/test-setup.ts'],
          include: ['src/**/*.test.tsx', 'src/**/*.test.ts'],
          // Need a dsl-ui newer than the installed one (DialogButton; SearchBar ariaLabel/onKeyDown): run by vitest.candidates.config.ts against the dsl-view sources.
          exclude: [...configDefaults.exclude, 'src/dsl-view-candidates/useConfirmNotifyDialog.test.tsx', 'src/dsl-view-candidates/LogPane.test.tsx'],
        },
      },
      {
        root: __dirname,
        test: {
          name: 'lib',
          globalSetup: ['./test/global-setup.ts'],
          setupFiles: ['./test/test-setup.ts'],
          globals: true,
          environment: 'node',
          restoreMocks: true,
          include: ['test/**/*.test.{ts,tsx}'],
        },
      },
    ],
  },
});
