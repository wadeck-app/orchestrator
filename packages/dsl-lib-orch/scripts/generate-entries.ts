/**
 * Generates src/generated/entries.tsx: one registry entry per dsl-ui component and per component of this
 * package (src/components).
 *
 *   npm run entries --workspace=packages/dsl-lib-orch
 *
 * Same generator as any dsl app (dsl-renderer's buildEntriesFile). Its vite plugin and dsl.config.yaml
 * name other packages' components by package name; here the components are this package's own, so the
 * folder is given directly and the entries import them by relative path (../components/X.js). The file is
 * committed, like any generated source, and generateEntries.test.ts fails when it is stale.
 *
 * No post-generation patch: the two defects older dsl-renderer releases had (RouterProvider rendered without
 * its children, DataTableProps without its type argument) are fixed in the installed one, and
 * generateEntries.test.ts fails if either comes back.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { buildEntriesFile, generateKnownKeysManifest } from '@wadeck-app/dsl-renderer/build/entriesGenerator';
import { LIB_EXTRA_TYPES } from '../src/libTypes.js';
import { COMPONENTS_DIR, LIB_ENTRIES, LIB_KNOWN_KEYS, PACKAGE_DIR } from '../src/paths.js';

const require = createRequire(import.meta.url);

interface WatchDir {
  pkg: string;
  absDir: string;
}

function componentsDir(pkg: string, dir: string): WatchDir {
  if (!fs.existsSync(dir)) {
    throw new Error(`generate-entries: ${pkg} has no components directory at ${dir}. Run "npm install" at the repository root so dsl-ui is installed, and check src/components exists in this package.`);
  }
  return { pkg, absDir: dir };
}

/** dsl-ui first, then this package: the order dsl-renderer's own vite plugin uses. */
function resolveWatchDirs(): WatchDir[] {
  const dslUi = path.join(path.dirname(require.resolve('@wadeck-app/dsl-ui/package.json')), 'src', 'components');
  return [
    componentsDir('dsl-ui', dslUi),
    componentsDir('dsl-lib-orch', COMPONENTS_DIR),
  ];
}

/**
 * Runs the generator with fs.readdirSync answering in byte order.
 *
 * dsl-renderer finds the component files with readdirSync and never sorts, so the entries came out in the file
 * system's order: case-insensitive on Windows (RunningBannerDetail before RunTelemetry), byte order on Linux and
 * macOS (the reverse). A file generated on one machine then differed from what CI generated on another, and
 * generateEntries.test.ts failed on ubuntu and macOS only. Sorting here makes the file the same everywhere.
 */
function withByteOrderListing<T>(run: () => T): T {
  const real = fs.readdirSync;
  fs.readdirSync = ((...args: Parameters<typeof fs.readdirSync>) => {
    const result = (real as (...a: unknown[]) => unknown).apply(fs, args);
    // Only plain name lists: a listing with file types (Dirent) is left as it came.
    return Array.isArray(result) && result.every((entry) => typeof entry === 'string')
      ? [...result].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
      : result;
  }) as typeof fs.readdirSync;
  try {
    return run();
  } finally {
    fs.readdirSync = real;
  }
}

/** The content of src/generated/entries.tsx, nothing written. */
export function generateEntries(): string {
  // Package imports ('@wadeck-app/dsl-ui/dist/...'), not monorepo-relative ones: dsl-ui is an installed package here.
  return withByteOrderListing(() => buildEntriesFile(PACKAGE_DIR, resolveWatchDirs(), undefined, { usePackageImports: true }));
}

/**
 * The content of src/generated/known-keys.json, nothing written: the components of this package as generateKnownKeysManifest reads
 * them, plus the dsl-ui built-ins the library re-exports under the module's id (LIB_EXTRA_TYPES). Those are not in src/components, so
 * without their rows `app-core-cli check` reports the views that use them as an unknown component type.
 */
export function generateKnownKeys(): string {
  const own = withByteOrderListing(() => generateKnownKeysManifest([COMPONENTS_DIR])) as Record<string, unknown>;
  const dslUiFile = path.join(path.dirname(require.resolve('@wadeck-app/dsl-ui/package.json')), 'src', 'known-keys.json');
  if (!fs.existsSync(dslUiFile)) {
    throw new Error(`generate-entries: ${dslUiFile} does not exist, so the keys of ${LIB_EXTRA_TYPES.join(', ')} cannot be taken from dsl-ui. Run "npm install" at the repository root, or update this script to where dsl-ui keeps its known-keys.`);
  }
  const dslUi = JSON.parse(fs.readFileSync(dslUiFile, 'utf8')) as Record<string, unknown>;
  const merged: Record<string, unknown> = { ...own };
  for (const type of LIB_EXTRA_TYPES) {
    if (dslUi[type] === undefined) {
      throw new Error(`generate-entries: dsl-ui's known-keys.json has no "${type}" (LIB_EXTRA_TYPES in src/libTypes.ts): the built-in was renamed or removed.`);
    }
    merged[type] = dslUi[type];
  }
  const sorted = Object.fromEntries(Object.entries(merged).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return `${JSON.stringify(sorted, null, 2)}\n`;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  fs.mkdirSync(path.dirname(LIB_ENTRIES), { recursive: true });
  fs.writeFileSync(LIB_ENTRIES, generateEntries(), 'utf8');
  process.stdout.write(`generated ${path.relative(process.cwd(), LIB_ENTRIES)}\n`);
  fs.writeFileSync(LIB_KNOWN_KEYS, generateKnownKeys(), 'utf8');
  process.stdout.write(`generated ${path.relative(process.cwd(), LIB_KNOWN_KEYS)}\n`);
}
