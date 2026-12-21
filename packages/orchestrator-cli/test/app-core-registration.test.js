'use strict';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fakeAppCore } from './helpers/app-core-fakes.js';

/*
 * The daemon tells app-core, at every start, where its module lives. This is best effort by design --
 * the daemon never waits on app-core -- but each outcome has to be distinguishable and say what to do,
 * because "the dashboard module did not show up in app-core" is otherwise a mystery with no trace.
 */

let getAppCoreConfigDir;
let findAppModuleManifest;
let registerOnStart;
before(async () => {
  ({ getAppCoreConfigDir, findAppModuleManifest, registerOnStart } = await import('../dist/app-core-registration.js'));
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orch-appcore-'));
after(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

function freshDir(name) {
  const dir = path.join(tmp, name);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

describe('findAppModuleManifest', () => {
  function layout(files) {
    const root = freshDir(`layout-${Math.random().toString(36).slice(2)}`);
    for (const file of files) {
      const full = path.join(root, file);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, '{}');
    }
    return path.join(root, 'orchestrator-cli');
  }

  it('finds the module shipped inside the installed package', () => {
    const packageRoot = layout(['orchestrator-cli/app-module/manifest.json']);
    assert.equal(findAppModuleManifest(packageRoot), path.join(packageRoot, 'app-module', 'manifest.json'));
  });

  it('falls back to the PACKAGED module of the sibling package in a source checkout', () => {
    const packageRoot = layout(['app-module-orchestrator/dist-module/manifest.json']);
    assert.equal(findAppModuleManifest(packageRoot), path.join(packageRoot, '..', 'app-module-orchestrator', 'dist-module', 'manifest.json'));
  });

  // app-core refuses a source manifest (no version, no backendEntryPath): registering it would only
  // trade a clear "not built" for a rejection further away.
  it('does not take the source manifest of the sibling for a module: only dist-module is registrable', () => {
    const packageRoot = layout(['app-module-orchestrator/manifest.json']);
    assert.equal(findAppModuleManifest(packageRoot), undefined);
  });

  it('prefers the installed one when both exist', () => {
    const packageRoot = layout(['orchestrator-cli/app-module/manifest.json', 'app-module-orchestrator/dist-module/manifest.json']);
    assert.equal(findAppModuleManifest(packageRoot), path.join(packageRoot, 'app-module', 'manifest.json'));
  });

  it('returns nothing when there is none', () => {
    assert.equal(findAppModuleManifest(layout([])), undefined);
  });
});

describe('registerOnStart', () => {
  function collect() {
    const lines = [];
    return { lines, log: line => lines.push(line) };
  }

  function packageWithModule() {
    const root = freshDir(`pkg-${Math.random().toString(36).slice(2)}`);
    const packageRoot = path.join(root, 'orchestrator-cli');
    fs.mkdirSync(path.join(packageRoot, 'app-module'), { recursive: true });
    fs.writeFileSync(path.join(packageRoot, 'app-module', 'manifest.json'), '{}');
    return packageRoot;
  }

  it('says so, and contacts nobody, when appCore is switched off', async () => {
    const appCore = await fakeAppCore((_req, res) => { res.writeHead(200); res.end('{}'); });
    const { lines, log } = collect();
    try {
      await registerOnStart({ enabled: false, devInstance: false, packageRoot: packageWithModule(), appCoreConfigDir: freshDir('cfg-off'), env: { APP_CORE_PORT: String(appCore.port) }, log });
      assert.deepEqual(appCore.seen, []);
      assert.equal(lines.length, 1);
      assert.match(lines[0], /turned off.*appCore: false/);
    } finally {
      await appCore.close();
    }
  });

  it('never registers a development instance: a checkout must not replace the installed module', async () => {
    const appCore = await fakeAppCore((_req, res) => { res.writeHead(200); res.end('{}'); });
    const { lines, log } = collect();
    try {
      await registerOnStart({ enabled: true, devInstance: true, packageRoot: packageWithModule(), appCoreConfigDir: freshDir('cfg-dev'), env: { APP_CORE_PORT: String(appCore.port) }, log });
      assert.deepEqual(appCore.seen, []);
      assert.match(lines[0], /development instance/);
    } finally {
      await appCore.close();
    }
  });

  it('says where it looked when the package carries no module, instead of staying silent', async () => {
    const { lines, log } = collect();
    await registerOnStart({ enabled: true, devInstance: false, packageRoot: path.join(freshDir('empty-pkg'), 'orchestrator-cli'), appCoreConfigDir: freshDir('cfg-nomod'), env: {}, log });
    assert.equal(lines.length, 1);
    assert.match(lines[0], /no app-module.*app-module[\\/]manifest\.json/s);
  });

  it('registers and logs the outcome', async () => {
    const appCore = await fakeAppCore((_req, res) => { res.writeHead(200); res.end('{}'); });
    const { lines, log } = collect();
    try {
      await registerOnStart({ enabled: true, devInstance: false, packageRoot: packageWithModule(), orchConfigDir: freshDir('orch-go'), moduleStamp: 'v1', appCoreConfigDir: freshDir('cfg-go'), env: { APP_CORE_PORT: String(appCore.port) }, log });
      assert.equal(appCore.seen.length, 1);
      assert.match(lines[0], /registered/);
    } finally {
      await appCore.close();
    }
  });

  it('logs a failure instead of throwing: a daemon must not fail to start because of app-core', async () => {
    const { lines, log } = collect();
    await assert.doesNotReject(registerOnStart({ enabled: true, devInstance: false, packageRoot: packageWithModule(), orchConfigDir: freshDir('orch-bad'), moduleStamp: 'v1', appCoreConfigDir: freshDir('cfg-badport'), env: { APP_CORE_PORT: 'not-a-port' }, log }));
    assert.match(lines[0], /registration failed.*APP_CORE_PORT/s);
  });
});

describe('getAppCoreConfigDir', () => {
  it('is the dev folder when no profile is set', () => {
    assert.equal(getAppCoreConfigDir({}), path.join(os.homedir(), '.config', 'app-core-dev'));
    assert.equal(getAppCoreConfigDir({ APP_CORE_PROFILE: '' }), path.join(os.homedir(), '.config', 'app-core-dev'));
    assert.equal(getAppCoreConfigDir({ APP_CORE_PROFILE: 'dev' }), path.join(os.homedir(), '.config', 'app-core-dev'));
  });

  it('is the prod folder only when the profile says prod', () => {
    assert.equal(getAppCoreConfigDir({ APP_CORE_PROFILE: 'prod' }), path.join(os.homedir(), '.config', 'app-core'));
  });

  it('lets APP_CORE_CONFIG_DIR win over the profile', () => {
    assert.equal(getAppCoreConfigDir({ APP_CORE_CONFIG_DIR: '/x/y', APP_CORE_PROFILE: 'prod' }), '/x/y');
  });

  it('refuses an unknown profile instead of landing on the other app', () => {
    assert.throws(() => getAppCoreConfigDir({ APP_CORE_PROFILE: 'prd' }), /Invalid APP_CORE_PROFILE: "prd"/);
  });

  it('logs the refusal of an unknown profile and registers nothing', async () => {
    const lines = [];
    await registerOnStart({ enabled: true, devInstance: false, packageRoot: path.join(freshDir('empty-pkg2'), 'orchestrator-cli'), env: { APP_CORE_PROFILE: 'prd' }, log: m => lines.push(m) });
    // The package has no module, which is checked after the dir: the profile error must come first.
    assert.ok(lines.some(l => l.includes('Invalid APP_CORE_PROFILE')), lines.join('\n'));
  });
});
