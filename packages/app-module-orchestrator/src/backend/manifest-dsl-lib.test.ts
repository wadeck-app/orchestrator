import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const semver = require('semver') as {
  minVersion: (range: string, options: { includePrerelease: boolean }) => { version: string } | null;
  gte: (a: string, b: string, options: { includePrerelease: boolean }) => boolean;
  satisfies: (version: string, range: string, options: { includePrerelease: boolean }) => boolean;
};

const packageDir = join(dirname(fileURLToPath(import.meta.url)), '../..');
const manifest = JSON.parse(readFileSync(join(packageDir, 'manifest.json'), 'utf8')) as {
  dslLib: { shared: Record<string, string> };
};
const readInstalledVersion = (name: string): string =>
  (JSON.parse(readFileSync(join(packageDir, '../../node_modules', name, 'package.json'), 'utf8')) as { version: string }).version;
const loose = { includePrerelease: true };

// The module's dsl-ui and dsl-renderer are NOT its own: app-core's shell provides them at runtime (singleton), so a module may only
// use exports that the shell's version has. Seen live on 2026-11-29: this module used useToastFlash and useConfirmNotifyDialog
// (dsl-ui 434) while the shell served 429, and two components failed to render ("(0 , x.useToastFlash) is not a function").
// The shell refuses a module whose declared range its version does not satisfy, with a reason, instead of crashing the page: that
// only works if the range is at least as high as what the module imports. Build 442 shipped the LogPane props the log viewer
// uses (showFollowToggle, search 'external', renderLineText, variant 'bare', textClassName, fillHeight 'parent', emptyText).
// Build 453 shipped the ribbon props of Card (the job card's type ribbon); build 488 the icon names on buttons, the ButtonLink link variant, KeyValueList, the Progress track token and Text data.
// Build 495: the icon names clock, power, calendar-clock, hand, flame, layout-grid and layout-list, Text tone warning, the Card ribbon taking the place of the top padding, and DataTable ignoring clicks on controls nested in a row.
// Build 499: FieldTags takes suggestions (the tags field). Build 507: the shell and the module checks the static rules of the renderer (floor kept at what the shell served when this module was last packaged).
// Build 497: the icon names arrow-down, circle-off, maximize, minimize, pause, rotate-cw and wand (icons for the log toolbar).
// Build 561: LogPane ink, Link inherit, BackLink inline, HorizontalStack minColumn and dimmed, Tooltip fill.
// Build 574: Link external sameTab (a local file opens in the same tab). Build 569: Link children and size inherit, the stacks' aria-describedby, BackLink children and maxWidth, AppLink aria-current page.
// Build 655: FieldKeyValueList (the exit code messages and the environment variables of the job form).
const FIRST_BUILD_WITH_THE_EXPORTS_WE_IMPORT = '2026.12.20-655';

describe('manifest dslLib.shared: the range covers the exports the module imports', () => {
  for (const name of ['@wadeck-app/dsl-ui', '@wadeck-app/dsl-renderer']) {
    it(`${name} demands at least build 434 of the shell`, () => {
      const range = manifest.dslLib.shared[name];
      expect(range, `manifest.json dslLib.shared has no entry for ${name}`).toBeTypeOf('string');
      const lowest = semver.minVersion(range!, loose);
      expect(lowest, `${name}: "${range}" is not a semver range`).not.toBeNull();
      expect(
        semver.gte(lowest!.version, FIRST_BUILD_WITH_THE_EXPORTS_WE_IMPORT, loose),
        `${name} "${range}" accepts shells older than ${FIRST_BUILD_WITH_THE_EXPORTS_WE_IMPORT}, which lack exports this module imports (a page would crash instead of the module being refused)`,
      ).toBe(true);
    });

    it(`${name} installed here satisfies the range the manifest declares`, () => {
      const installed = readInstalledVersion(name);
      expect(semver.satisfies(installed, manifest.dslLib.shared[name]!, loose), `${name} ${installed} does not satisfy "${manifest.dslLib.shared[name]}"`).toBe(true);
    });
  }
});
