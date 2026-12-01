'use strict';

// The updater is a detached process with stdio ignored: its only trace is <configDir>/logs/<day>.ndjson. On 2026-12-01 a Mac
// logged the same "update aborted" line 35 times in 20 hours and nothing else showed it. `orch status` now reads that log.
const { test, describe, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { readUpdateFailures, describeUpdateFailures, readTailOf } = require('../src/update-failures');
const { runCli } = require('../src/cli');

const PKG = '@wadeck-app/orchestrator-cli';
const REAL_MSG = `${PKG} update aborted: cannot resolve 'npm root -g': spawnSync npm ENOENT. Without a usable entry point the post-install self-check cannot be armed, so an unverified upgrade would have no rollback. Repair with: npm install -g ${PKG}@latest`;

const dirs = [];
afterEach(() => {
  process.exitCode = 0;
  while (dirs.length > 0) {
    try { fs.rmSync(dirs.pop(), { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

function tmp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orch-upd-fail-'));
  dirs.push(dir);
  fs.mkdirSync(path.join(dir, 'logs'));
  return dir;
}
const line = (ts, level, msg) => JSON.stringify({ ts, level, msg }) + '\n';
const fail = (ts, msg = REAL_MSG) => line(ts, 'error', msg);
const ok = (ts) => line(ts, 'info', `${PKG} is up to date (1.0.0)`);
const day = (dir, d, text) => fs.writeFileSync(path.join(dir, 'logs', `${d}.ndjson`), text);
const NOW = new Date('2026-12-01T22:00:00.000Z');
const read = (dir, extra = {}) => readUpdateFailures({ configDir: dir, now: NOW, ...extra });

describe('readUpdateFailures', () => {
  test('no log at all: not failing, nothing unreadable', () => {
    const r = read(tmp());
    assert.equal(r.failing, false);
    assert.deepEqual(r.unreadable, []);
  });

  test('only successes: not failing', () => {
    const dir = tmp();
    day(dir, '2026-12-01', ok('2026-12-01T10:00:00.000Z') + line('2026-12-01T11:00:00.000Z', 'info', `${PKG} updated to 2.0.0`));
    assert.equal(read(dir).failing, false);
  });

  test('a success after failures: not failing', () => {
    const dir = tmp();
    day(dir, '2026-12-01', fail('2026-12-01T10:00:00.000Z') + fail('2026-12-01T10:35:00.000Z') + ok('2026-12-01T11:00:00.000Z'));
    assert.equal(read(dir).failing, false);
  });

  test('consecutive failures: count, since and last', () => {
    const dir = tmp();
    day(dir, '2026-12-01',
      ok('2026-12-01T00:00:00.000Z') + fail('2026-12-01T00:34:00.000Z') + fail('2026-12-01T01:09:00.000Z') + fail('2026-12-01T21:02:18.691Z'));
    const r = read(dir);
    assert.equal(r.failing, true);
    assert.equal(r.attempts, 3);
    assert.equal(r.since, '2026-12-01T00:34:00.000Z');
    assert.equal(r.lastAt, '2026-12-01T21:02:18.691Z');
  });

  test('neutral lines and garbage between failures do not reset the streak', () => {
    const dir = tmp();
    day(dir, '2026-12-01',
      fail('2026-12-01T10:00:00.000Z') + 'not json\n' + '{"ts":1}\n' + '\n' + '[1,2]\n'
      + line('2026-12-01T10:30:00.000Z', 'info', `${PKG} check skipped: last checked 3m ago`)
      + line('2026-12-01T10:31:00.000Z', 'info', 'something else') + fail('2026-12-01T11:00:00.000Z'));
    const r = read(dir);
    assert.equal(r.attempts, 2);
    assert.equal(r.failing, true);
  });

  test('the real line: reason is its first sentence, fix is the Repair with part', () => {
    const dir = tmp();
    day(dir, '2026-12-01', fail('2026-12-01T21:02:18.691Z'));
    const r = read(dir);
    assert.equal(r.reason, "cannot resolve 'npm root -g': spawnSync npm ENOENT");
    assert.equal(r.fix, `npm install -g ${PKG}@latest`);
  });

  test('a failure with no repair hint falls back to orch cli update; a fetch failure counts', () => {
    const dir = tmp();
    day(dir, '2026-12-01', line('2026-12-01T10:00:00.000Z', 'warn', `${PKG} version fetch failed: Error: getaddrinfo ENOTFOUND registry`));
    const r = read(dir);
    assert.equal(r.failing, true);
    assert.match(r.reason, /^version fetch failed: Error: getaddrinfo ENOTFOUND registry/);
    assert.equal(r.fix, 'orch cli update');
  });

  test('the reason is capped', () => {
    const dir = tmp();
    day(dir, '2026-12-01', fail('2026-12-01T10:00:00.000Z', `${PKG} update aborted: ${'x'.repeat(2000)}`));
    assert.ok(read(dir).reason.length <= 200);
  });

  test('two days spanning a midnight: one streak', () => {
    const dir = tmp();
    day(dir, '2026-11-30', ok('2026-11-30T20:00:00.000Z') + fail('2026-11-30T23:30:00.000Z'));
    day(dir, '2026-12-01', fail('2026-12-01T00:05:00.000Z') + fail('2026-12-01T00:40:00.000Z'));
    const r = read(dir);
    assert.equal(r.attempts, 3);
    assert.equal(r.since, '2026-11-30T23:30:00.000Z');
  });

  test('a success yesterday followed by a failure today is a streak of one; older days are not read', () => {
    const dir = tmp();
    day(dir, '2026-11-29', fail('2026-11-29T10:00:00.000Z'));
    day(dir, '2026-11-30', ok('2026-11-30T20:00:00.000Z'));
    day(dir, '2026-12-01', fail('2026-12-01T00:05:00.000Z'));
    assert.equal(read(dir).attempts, 1);
  });

  test('a 300 KB log: only the last 256 KB is read, and the cut line is dropped', () => {
    const dir = tmp();
    const filler = line('2026-12-01T01:00:00.000Z', 'info', 'x'.repeat(900));
    const body = filler.repeat(330) + fail('2026-12-01T20:00:00.000Z');
    assert.ok(Buffer.byteLength(body) > 300 * 1024);
    day(dir, '2026-12-01', body);
    let bytes = 0;
    const r = readUpdateFailures({
      configDir: dir, now: NOW,
      readTail: (file, max) => { const out = readTailOf(file, max); bytes = Math.max(bytes, Buffer.byteLength(out.text)); return out; },
    });
    assert.ok(bytes <= 256 * 1024, `read ${bytes}`);
    assert.equal(r.attempts, 1);
    assert.equal(r.failing, true);
  });

  test('an unreadable log is reported with its path and cause, never skipped', () => {
    const dir = tmp();
    day(dir, '2026-12-01', fail('2026-12-01T10:00:00.000Z'));
    const r = read(dir, { readTail: () => { const e = new Error("EACCES: permission denied, open 'x'"); e.code = 'EACCES'; throw e; } });
    assert.equal(r.unreadable.length, 2);
    assert.match(r.unreadable[0].cause, /EACCES/);
    assert.ok(r.unreadable[0].path.endsWith('.ndjson'));
    assert.equal(describeUpdateFailures(r).filter((l) => l.startsWith('auto-update: cannot read its log')).length, 2);
  });

  test('a missing file is not an error (no log that day)', () => {
    const dir = tmp();
    day(dir, '2026-12-01', ok('2026-12-01T10:00:00.000Z'));
    assert.deepEqual(read(dir).unreadable, []);
  });
});

describe('describeUpdateFailures', () => {
  test('the exact failing line', () => {
    const dir = tmp();
    day(dir, '2026-12-01', fail('2026-12-01T00:34:10.000Z') + fail('2026-12-01T21:02:18.691Z'));
    assert.deepEqual(describeUpdateFailures(read(dir)), [
      `auto-update: FAILING since 2026-12-01 00:34Z (2 attempts, last 21:02Z): cannot resolve 'npm root -g': spawnSync npm ENOENT. Fix: npm install -g ${PKG}@latest`,
    ]);
  });

  test('nothing when not failing', () => {
    assert.deepEqual(describeUpdateFailures(read(tmp())), []);
  });
});

describe('orch status', () => {
  async function status(dir, { json = false, config } = {}) {
    if (config !== undefined) {
      fs.writeFileSync(path.join(dir, 'config.yml'), config);
    }
    const out = [];
    const origLog = console.log;
    const origTty = process.stdout.isTTY;
    console.log = (...a) => { out.push(a.join(' ')); };
    Object.defineProperty(process.stdout, 'isTTY', { value: !json, configurable: true });
    try {
      await runCli(json ? ['status', '--json'] : ['status'], {
        send: async (c) => (c === 'version' ? { pid: 1, port: 2, uptime: 3 } : {}),
        startDaemon: () => {}, configDir: dir,
        updateFailuresNow: NOW,
      });
    } finally {
      console.log = origLog;
      Object.defineProperty(process.stdout, 'isTTY', { value: origTty, configurable: true });
    }
    return out.join('\n');
  }

  test('failing: a marked line in text and the structure in JSON', async () => {
    const dir = tmp();
    day(dir, '2026-12-01', fail('2026-12-01T00:34:10.000Z') + fail('2026-12-01T21:02:18.691Z'));
    const text = await status(dir);
    assert.ok(text.split('\n').some((l) => l.startsWith('auto-update: FAILING since 2026-12-01 00:34Z (2 attempts, last 21:02Z)')), text);
    const json = JSON.parse(await status(dir, { json: true }));
    assert.equal(json.autoUpdate.failing, true);
    assert.equal(json.autoUpdate.attempts, 2);
  });

  test('clean: no auto-update line and no JSON key', async () => {
    const dir = tmp();
    day(dir, '2026-12-01', fail('2026-12-01T00:34:10.000Z') + ok('2026-12-01T21:02:18.691Z'));
    assert.doesNotMatch(await status(dir), /auto-update/);
    assert.equal(JSON.parse(await status(dir, { json: true })).autoUpdate, undefined);
  });

  test('autoUpdate: false: nothing even with failures in the log', async () => {
    const dir = tmp();
    day(dir, '2026-12-01', fail('2026-12-01T00:34:10.000Z'));
    assert.doesNotMatch(await status(dir, { config: 'autoUpdate: false\n' }), /auto-update/);
  });
});
