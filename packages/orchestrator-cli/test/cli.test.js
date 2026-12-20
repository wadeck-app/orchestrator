'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const { runCli } = require('../src/cli');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeDeps(overrides = {}) {
  const calls = [];
  return {
    calls,
    deps: {
      // RPC-style send: (command, payload?) => result
      send: async (command, payload) => {
        calls.push({ command, payload });
        return overrides.sendResult ?? {};
      },
      startDaemon: async () => { calls.push({ command: 'START_DAEMON' }); },
      configDir: '/tmp/orch-test',
      ...overrides.deps,
    },
  };
}

async function run(argv, overrides = {}) {
  const { calls, deps } = makeDeps(overrides);
  let exitCode = 0;
  const origExit = process.exit;
  process.exit = (code) => { exitCode = code ?? 0; throw Object.assign(new Error('exit'), { exitCode }); };
  try {
    await runCli(argv, deps);
  } catch (e) {
    if (e.message !== 'exit') {
      throw e;
    }
  } finally {
    process.exit = origExit;
  }
  return { calls, exitCode };
}

// ---------------------------------------------------------------------------
// Job inspection
// ---------------------------------------------------------------------------

describe('orch list', () => {
  test('calls list-jobs', async () => {
    const { calls } = await run(['list'], { sendResult: [] });
    assert.equal(calls[0].command, 'list-jobs');
  });

  test('list --verbose still calls list-jobs', async () => {
    const { calls } = await run(['list', '--verbose'], { sendResult: [] });
    assert.equal(calls[0].command, 'list-jobs');
  });
});

describe('orch show', () => {
  test('calls get-job with id', async () => {
    const { calls } = await run(['show', 'my-job'], { sendResult: { id: 'my-job' } });
    assert.equal(calls[0].command, 'get-job');
    assert.equal(calls[0].payload.id, 'my-job');
  });
});

describe('orch status', () => {
  test('calls version', async () => {
    const { calls } = await run(['status'], { sendResult: { pid: 1, port: 47900 } });
    assert.equal(calls[0].command, 'version');
  });
});

// ---------------------------------------------------------------------------
// Daemon lifecycle
// ---------------------------------------------------------------------------

describe('orch stop', () => {
  test('calls quit', async () => {
    const fs = require('node:fs');
    const os = require('node:os');
    const path = require('node:path');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orch-stop-test-'));
    fs.writeFileSync(path.join(dir, 'config.port'), JSON.stringify({ pid: process.pid, port: 47900 }));
    try {
      const { calls } = await run(['stop'], { deps: { configDir: dir } });
      // After a look at the running jobs (list-state), which is what lets stop say which of them keep running.
      assert.equal(calls[calls.length - 1].command, 'quit');
    } finally {
      fs.rmSync(dir, { recursive: true });
    }
  });

  test('prints not running when daemon is down', async () => {
    const { calls } = await run(['stop']);
    assert.equal(calls.length, 0);
  });
});

describe('orch restart', () => {
  test('calls restart', async () => {
    const { calls } = await run(['restart']);
    assert.ok(calls.some((c) => c.command === 'restart'), 'restart was not sent');
  });
});

// ---------------------------------------------------------------------------
// Add cron
// ---------------------------------------------------------------------------

describe('orch add cron', () => {
  test('calls add-job with correct payload', async () => {
    const { calls } = await run([
      'add', 'cron', 'my-cron',
      '--schedule', '0 8 * * *',
      '--command', 'npm run scrape',
    ]);
    assert.equal(calls[0].command, 'add-job');
    assert.equal(calls[0].payload.id, 'my-cron');
    assert.equal(calls[0].payload.type, 'cron');
    assert.equal(calls[0].payload.schedule, '0 8 * * *');
    assert.equal(calls[0].payload.command, 'npm run scrape');
  });

  test('--disabled sets enabled=false', async () => {
    const { calls } = await run(['add', 'cron', 'x', '--schedule', '0 8 * * *', '--command', 'echo hi', '--disabled']);
    assert.equal(calls[0].payload.enabled, false);
  });

  test('exits 4 if --schedule missing', async () => {
    const { exitCode } = await run(['add', 'cron', 'x', '--command', 'echo hi']);
    assert.equal(exitCode, 4);
  });

  test('exits 4 if --command missing', async () => {
    const { exitCode } = await run(['add', 'cron', 'x', '--schedule', '0 8 * * *']);
    assert.equal(exitCode, 4);
  });
});

// ---------------------------------------------------------------------------
// Add startup
// ---------------------------------------------------------------------------

describe('orch add startup', () => {
  test('calls add-job with correct payload', async () => {
    const { calls } = await run([
      'add', 'startup', 'wdrive',
      '--command', '/usr/bin/wdrive',
      '--delay', '30',
    ]);
    assert.equal(calls[0].command, 'add-job');
    assert.equal(calls[0].payload.type, 'startup');
    assert.equal(calls[0].payload.delaySeconds, 30);
    assert.equal(calls[0].payload.command, '/usr/bin/wdrive');
  });

  test('exits 4 if --command missing', async () => {
    const { exitCode } = await run(['add', 'startup', 'x']);
    assert.equal(exitCode, 4);
  });
});

// ---------------------------------------------------------------------------
// Mutation commands
// ---------------------------------------------------------------------------

describe('orch remove', () => {
  test('calls remove-job with id', async () => {
    const { calls } = await run(['remove', 'my-job']);
    assert.equal(calls[0].command, 'remove-job');
    assert.equal(calls[0].payload.id, 'my-job');
  });

  test('prints what the daemon could not delete, with the reason', async () => {
    const errs = [];
    const origErr = console.error;
    console.error = (m) => { errs.push(String(m)); };
    try {
      await run(['remove', 'my-job'], { sendResult: { leftovers: [{ path: 'C:/cfg/telemetry/my-job.ndjson', reason: 'EBUSY: locked' }] } });
    } finally {
      console.error = origErr;
    }
    assert.match(errs.join('\n'), /telemetry[\\/]my-job\.ndjson: EBUSY: locked/);
  });
});

describe('orch enable / disable', () => {
  test('enable calls enable-job with id', async () => {
    const { calls } = await run(['enable', 'my-job']);
    assert.equal(calls[0].command, 'enable-job');
    assert.equal(calls[0].payload.id, 'my-job');
  });

  test('disable calls disable-job with id', async () => {
    const { calls } = await run(['disable', 'my-job']);
    assert.equal(calls[0].command, 'disable-job');
    assert.equal(calls[0].payload.id, 'my-job');
  });
});

describe('orch edit', () => {
  test('calls edit-job with id and updates', async () => {
    const { calls } = await run(['edit', 'my-job', '--label', 'New label']);
    assert.equal(calls[0].command, 'edit-job');
    assert.equal(calls[0].payload.id, 'my-job');
    assert.equal(calls[0].payload.updates.label, 'New label');
    assert.equal(Object.keys(calls[0].payload.updates).length, 1);
  });

  test('no --unset means no unset in the payload at all', async () => {
    const { calls } = await run(['edit', 'my-job', '--label', 'New label']);
    assert.ok(!('unset' in calls[0].payload), 'an empty unset was sent for nothing');
  });
});

// Which exit codes mean "nothing was done" belongs to the program being launched, not to orch, so it
// is configured per job. The scrapers document 2 as "another instance is already running - not a
// failure"; for another binary 2 could be a genuine fault.
describe('--skip-exit-codes', () => {
  test('add accepts a single code', async () => {
    const { calls } = await run(['add', 'cron', 'wa', '--schedule', '0 8 * * *',
      '--command', 'npm run scrape', '--skip-exit-codes', '2']);
    assert.equal(calls[0].command, 'add-job');
    assert.deepEqual(calls[0].payload.skipExitCodes, [2]);
  });

  test('add accepts a comma-separated list, as numbers', async () => {
    const { calls } = await run(['add', 'cron', 'wa', '--schedule', '0 8 * * *',
      '--command', 'npm run scrape', '--skip-exit-codes', '2,75']);
    assert.deepEqual(calls[0].payload.skipExitCodes, [2, 75]);
  });

  test('a job without the flag sends nothing, keeping the old default', async () => {
    const { calls } = await run(['add', 'cron', 'wa', '--schedule', '0 8 * * *',
      '--command', 'npm run scrape']);
    assert.ok(!('skipExitCodes' in calls[0].payload));
  });

  test('edit sets it on an existing job', async () => {
    const { calls } = await run(['edit', 'wa', '--skip-exit-codes', '2']);
    assert.equal(calls[0].command, 'edit-job');
    assert.deepEqual(calls[0].payload.updates.skipExitCodes, [2]);
  });

  test('edit --unset clears it', async () => {
    const { calls } = await run(['edit', 'wa', '--unset', 'skipExitCodes']);
    assert.deepEqual(calls[0].payload.unset, ['skipExitCodes']);
  });

  test('a non-numeric code is refused locally, before the daemon is contacted', async () => {
    const origError = console.error;
    let stderr = '';
    console.error = (msg) => { stderr += `${msg}\n`; };
    try {
      const { exitCode, calls } = await run(['edit', 'wa', '--skip-exit-codes', 'two']);
      assert.equal(exitCode, 4, 'a non-numeric exit code should be a validation error');
      assert.match(stderr, /two/, `the error does not quote what was typed: ${stderr}`);
      assert.equal(calls.length, 0);
    } finally {
      console.error = origError;
    }
  });
});

// `orch edit` patches: an absent flag leaves the field alone, so clearing an option needs its own
// spelling. --unset is that spelling.
describe('orch edit --unset', () => {
  async function runCapturingErrors(argv) {
    const origError = console.error;
    let stderr = '';
    console.error = (msg) => { stderr += `${msg}\n`; };
    try {
      const result = await run(argv);
      return { ...result, stderr };
    } finally {
      console.error = origError;
    }
  }

  test('sends the field in unset, next to updates', async () => {
    const { calls } = await run(['edit', 'my-job', '--unset', 'cwd']);
    assert.equal(calls[0].command, 'edit-job');
    assert.equal(calls[0].payload.id, 'my-job');
    assert.deepEqual(calls[0].payload.unset, ['cwd']);
    assert.deepEqual(calls[0].payload.updates, {}, 'unset leaked into updates');
  });

  test('a comma-separated list clears several fields', async () => {
    const { calls } = await run(['edit', 'my-job', '--unset', 'cwd,label']);
    assert.deepEqual(calls[0].payload.unset, ['cwd', 'label']);
  });

  test('the flag repeats', async () => {
    const { calls } = await run(['edit', 'my-job', '--unset', 'cwd', '--unset', 'liveness']);
    assert.deepEqual(calls[0].payload.unset, ['cwd', 'liveness']);
  });

  test('clearing one field and setting another in one command', async () => {
    const { calls } = await run(['edit', 'my-job', '--unset', 'cwd', '--label', 'Renamed']);
    assert.deepEqual(calls[0].payload.unset, ['cwd']);
    assert.equal(calls[0].payload.updates.label, 'Renamed');
  });

  test('an unknown field is refused locally, with the valid names', async () => {
    const { exitCode, stderr, calls } = await runCapturingErrors(['edit', 'my-job', '--unset', 'workdir']);
    assert.equal(exitCode, 4, 'a bad field name should be a validation error');
    assert.match(stderr, /workdir/);
    assert.match(stderr, /cwd/, `the error does not list the real field names: ${stderr}`);
    assert.equal(calls.length, 0, 'the daemon was contacted with a field it will only reject');
  });

  test('a required field is refused by name, saying it is required', async () => {
    const { exitCode, stderr } = await runCapturingErrors(['edit', 'my-job', '--unset', 'command']);
    assert.equal(exitCode, 4);
    assert.match(stderr, /command/);
    assert.match(stderr, /required/i);
  });

  // `orch edit j --unset --label x` -- flag() would happily read "--label" as the field name.
  test('a missing field name is refused, not read from the next flag', async () => {
    const { exitCode, stderr } = await runCapturingErrors(['edit', 'my-job', '--unset', '--label', 'x']);
    assert.equal(exitCode, 4);
    assert.match(stderr, /--unset/, `the error does not name the flag: ${stderr}`);
  });

  test('--unset as the last argument with nothing after it is refused', async () => {
    const { exitCode, stderr } = await runCapturingErrors(['edit', 'my-job', '--unset']);
    assert.equal(exitCode, 4);
    assert.match(stderr, /--unset/);
  });

  test('setting and clearing the same field is refused before the daemon sees it', async () => {
    const { exitCode, stderr, calls } = await runCapturingErrors(
      ['edit', 'my-job', '--cwd', 'C:/tmp', '--unset', 'cwd'],
    );
    assert.equal(exitCode, 4);
    assert.match(stderr, /cwd/);
    assert.equal(calls.length, 0);
  });
});

describe('orch trigger', () => {
  test('fire-and-forget by default', async () => {
    const { calls } = await run(['trigger', 'my-job']);
    assert.equal(calls[0].command, 'trigger-job');
    assert.equal(calls[0].payload.id, 'my-job');
    assert.equal(calls[0].payload.wait, false);
  });

  test('--wait sets wait:true', async () => {
    const { calls } = await run(['trigger', 'my-job', '--wait']);
    assert.equal(calls[0].payload.wait, true);
  });
});

// ---------------------------------------------------------------------------
// Error handling
// ---------------------------------------------------------------------------

describe('unknown command', () => {
  test('exits with code 1', async () => {
    const { exitCode } = await run(['foobar']);
    assert.equal(exitCode, 1);
  });
});

// ---------------------------------------------------------------------------
// orch logs (top-level alias, Decision #TBD)
// ---------------------------------------------------------------------------

describe('orch logs (top-level)', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');

  test('does not exit with error when log file exists', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orch-logs-test-'));
    // orch logs now reads logs/daemon/daemon-YYYY-MM-DD.log (daemon operational log)
    const daemonLogsDir = path.join(dir, 'logs', 'daemon');
    fs.mkdirSync(daemonLogsDir, { recursive: true });
    const today = new Date().toISOString().slice(0, 10);
    const logFile = path.join(daemonLogsDir, `daemon-${today}.log`);
    fs.writeFileSync(logFile, 'test log line\n');
    try {
      const written = [];
      const origWrite = process.stdout.write.bind(process.stdout);
      process.stdout.write = (chunk) => { written.push(chunk); return true; };
      const { exitCode } = await run(['logs'], { deps: { configDir: dir } });
      process.stdout.write = origWrite;
      assert.equal(exitCode, 0, 'orch logs must exit 0 when log file exists');
      assert.ok(written.join('').includes('test log line'), 'orch logs must print log contents');
    } finally {
      fs.rmSync(dir, { recursive: true });
    }
  });

  test('prints message and exits 0 when no log file for today', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orch-logs-nofile-'));
    try {
      const written = [];
      const origWrite = process.stdout.write.bind(process.stdout);
      process.stdout.write = (chunk) => { written.push(chunk); return true; };
      const { exitCode } = await run(['logs'], { deps: { configDir: dir } });
      process.stdout.write = origWrite;
      assert.equal(exitCode, 0, 'orch logs must exit 0 with helpful message when no log file');
      assert.ok(written.join('').includes('No daemon log'), 'must mention missing log file');
    } finally {
      fs.rmSync(dir, { recursive: true });
    }
  });
});

// ---------------------------------------------------------------------------
// orch logs --job <id>
//
// RunLogger (src/logger.ts) writes one file per execution --
// logs/jobs/<id>/<id>-<startedAt>.log -- not one aggregate file per day.
// `orch logs --job` must assemble today's runs from those per-run files,
// oldest first, and must not misreport --job/--tail values as unknown args.
// ---------------------------------------------------------------------------

describe('orch logs --job', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');

  function writeJobRunLog(dir, jobId, startedAt, content) {
    const jobLogDir = path.join(dir, 'logs', 'jobs', jobId);
    fs.mkdirSync(jobLogDir, { recursive: true });
    const compact = startedAt.replace(/:/g, '-').slice(0, 19);
    fs.writeFileSync(path.join(jobLogDir, `${jobId}-${compact}.log`), content);
  }

  function captureStdout() {
    const written = [];
    const origWrite = process.stdout.write.bind(process.stdout);
    process.stdout.write = (chunk) => { written.push(chunk); return true; };
    return { written, restore: () => { process.stdout.write = origWrite; } };
  }

  function captureStderr() {
    const written = [];
    const origWrite = process.stderr.write.bind(process.stderr);
    process.stderr.write = (chunk) => { written.push(chunk); return true; };
    return { written, restore: () => { process.stderr.write = origWrite; } };
  }

  test('prints a per-job message and exits 0 when no run happened today', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orch-logs-job-nofile-'));
    const out = captureStdout();
    try {
      const { exitCode } = await run(['logs', '--job', 'codex-update'], { deps: { configDir: dir } });
      assert.equal(exitCode, 0, 'orch logs --job must exit 0 with helpful message when no run today');
      const text = out.written.join('');
      // stdout.isTTY is false under the test runner, so output is JSON-encoded and quotes
      // around the job id come back escaped (\") rather than literal (").
      assert.ok(text.includes('No logs for job'), 'must mention the missing-logs message');
      assert.ok(text.includes('codex-update'), 'must mention the specific job id');
      assert.ok(text.includes('today'), 'must mention the missing-logs message');
    } finally {
      out.restore();
      fs.rmSync(dir, { recursive: true });
    }
  });

  test('concatenates every run of today, oldest first, from the per-run log files', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orch-logs-job-multi-'));
    const today = new Date().toISOString().slice(0, 10);
    try {
      // Written out of chronological order to prove the result is sorted, not insertion order.
      writeJobRunLog(dir, 'codex-update', `${today}T14:37:57`, '[2026-01-01 14:37:57] run three\n');
      writeJobRunLog(dir, 'codex-update', `${today}T13:49:46`, '[2026-01-01 13:49:46] run one\n');
      writeJobRunLog(dir, 'codex-update', `${today}T14:11:14`, '[2026-01-01 14:11:14] run two\n');

      const out = captureStdout();
      let exitCode;
      try {
        ({ exitCode } = await run(['logs', '--job', 'codex-update'], { deps: { configDir: dir } }));
      } finally {
        out.restore();
      }
      const text = out.written.join('');
      assert.equal(exitCode, 0);
      const posOne   = text.indexOf('run one');
      const posTwo   = text.indexOf('run two');
      const posThree = text.indexOf('run three');
      assert.ok(posOne !== -1 && posTwo !== -1 && posThree !== -1, 'all three runs must be present');
      assert.ok(posOne < posTwo && posTwo < posThree, 'runs must appear oldest first, not file-write order');
    } finally {
      fs.rmSync(dir, { recursive: true });
    }
  });

  test('--job and --tail values are not reported as unknown arguments', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orch-logs-job-tail-'));
    const today = new Date().toISOString().slice(0, 10);
    try {
      writeJobRunLog(dir, 'codex-update', `${today}T14:37:57`, '[2026-01-01 14:37:57] only line\n');

      const out = captureStdout();
      const err = captureStderr();
      try {
        await run(['logs', '--job', 'codex-update', '--tail', '5'], { deps: { configDir: dir } });
      } finally {
        out.restore();
        err.restore();
      }
      assert.equal(err.written.join(''), '', 'must not warn about --job/--tail values as unknown arguments');
      assert.ok(out.written.join('').includes('only line'), 'must still print the log content');
    } finally {
      fs.rmSync(dir, { recursive: true });
    }
  });

  test('--tail limits to the last N lines across the concatenated per-run content', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orch-logs-job-tailn-'));
    const today = new Date().toISOString().slice(0, 10);
    try {
      writeJobRunLog(dir, 'codex-update', `${today}T13:00:00`, '[2026-01-01 13:00:00] oldest\n');
      writeJobRunLog(dir, 'codex-update', `${today}T14:00:00`, '[2026-01-01 14:00:00] newest\n');

      const out = captureStdout();
      try {
        await run(['logs', '--job', 'codex-update', '--tail', '1'], { deps: { configDir: dir } });
      } finally {
        out.restore();
      }
      const text = out.written.join('');
      assert.ok(text.includes('newest'), '--tail 1 must keep the last line');
      assert.ok(!text.includes('oldest'), '--tail 1 must drop everything before the last line');
    } finally {
      fs.rmSync(dir, { recursive: true });
    }
  });
});

// ---------------------------------------------------------------------------
// --version, --pid, --help (Decision #20)
// ---------------------------------------------------------------------------

describe('--version', () => {
  test('prints version string and does not call send', async () => {
    const output = [];
    const origLog = console.log;
    console.log = (...a) => output.push(a.join(' '));
    try {
      const { calls } = await run(['--version']);
      assert.equal(calls.length, 0, '--version must not call send');
      assert.ok(output.length > 0, '--version must print something');
      assert.ok(output[0].length > 0, 'version string must be non-empty');
    } finally { console.log = origLog; }
  });

  for (const flag of ['-v', '-V']) {
    test(`${flag} prints the same version as --version`, async () => {
      const capture = async (args) => {
        const output = [];
        const origLog = console.log;
        console.log = (...a) => output.push(a.join(' '));
        try {
          const { calls } = await run(args);
          assert.equal(calls.length, 0, `${args[0]} must not call send`);
        } finally { console.log = origLog; }
        return output;
      };
      const expected = await capture(['--version']);
      assert.deepEqual(await capture([flag]), expected);
    });
  }
});

describe('--help', () => {
  test('prints help text and does not call send', async () => {
    const output = [];
    const origLog = console.log;
    console.log = (...a) => output.push(a.join(' '));
    try {
      const { calls } = await run(['--help']);
      assert.equal(calls.length, 0, '--help must not call send');
      assert.ok(output.join('\n').includes('orch'), 'help must mention orch');
    } finally { console.log = origLog; }
  });

  test('help command alias also works', async () => {
    const output = [];
    const origLog = console.log;
    console.log = (...a) => output.push(a.join(' '));
    try {
      await run(['help']);
      assert.ok(output.join('\n').length > 0, 'help must print something');
    } finally { console.log = origLog; }
  });
});

// ---------------------------------------------------------------------------
// --json flag (Decision #21)
// ---------------------------------------------------------------------------

describe('--json flag', () => {
  test('orch list --json outputs JSON array', async () => {
    const jobs = [{ id: 'test-job', type: 'cron', enabled: true, schedule: '0 * * * *' }];
    const output = [];
    const origLog = console.log;
    console.log = (...a) => output.push(a.join(' '));
    try {
      await run(['list', '--json'], { sendResult: jobs });
      const parsed = JSON.parse(output[0]);
      assert.ok(Array.isArray(parsed), '--json list must output JSON array');
      assert.equal(parsed[0].id, 'test-job');
    } finally { console.log = origLog; }
  });

  test('orch show --json outputs JSON object', async () => {
    const job = { id: 'test-job', type: 'cron' };
    const output = [];
    const origLog = console.log;
    console.log = (...a) => output.push(a.join(' '));
    try {
      await run(['show', 'test-job', '--json'], { sendResult: job });
      const parsed = JSON.parse(output[0]);
      assert.equal(parsed.id, 'test-job');
    } finally { console.log = origLog; }
  });
});

// ---------------------------------------------------------------------------
// orch cli self-check (D24 auto-update validation)
// ---------------------------------------------------------------------------

describe('orch cli self-check', () => {
  test('self-check exits 0 in quiet mode (no daemon required)', async () => {
    const { runCli } = require('../src/cli.ts');
    let exitCode = null;
    const origExit = process.exit;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    process.exit = (code) => { exitCode = code; throw new Error(`exit:${code}`); };
    const origEnv = process.env['CLI_SELF_CHECK_QUIET'];
    process.env['CLI_SELF_CHECK_QUIET'] = '1';
    // A failed check is only worth something if the failure says which one: what the run prints goes into the assertion.
    const printed = [];
    const origWrite = [process.stdout.write, process.stderr.write];
    process.stdout.write = (chunk) => { printed.push(String(chunk)); return true; };
    process.stderr.write = (chunk) => { printed.push(String(chunk)); return true; };
    try {
      await runCli(['cli', 'self-check'], {
        send: async () => ({}),
        startDaemon: () => {},
        configDir: require('node:os').tmpdir(),
      });
    } catch (e) {
      if (!(e instanceof Error) || !e.message.startsWith('exit:')) {
        throw e;
      }
    } finally {
      process.exit = origExit;
      [process.stdout.write, process.stderr.write] = origWrite;
      process.env['CLI_SELF_CHECK_QUIET'] = origEnv;
    }
    assert.equal(exitCode, 0, `self-check should exit 0 when all checks pass\n${printed.join('')}`);
  });

  test('unknown cli subcommand exits 1', async () => {
    const { runCli } = require('../src/cli.ts');
    let exitCode = null;
    const origExit = process.exit;
    const origErr = console.error;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    process.exit = (code) => { exitCode = code; throw new Error(`exit:${code}`); };
    console.error = () => {};
    try {
      await runCli(['cli', 'unknown-cmd'], {
        send: async () => ({}),
        startDaemon: () => {},
        configDir: require('node:os').tmpdir(),
      });
    } catch (e) {
      if (!(e instanceof Error) || !e.message.startsWith('exit:')) {
        throw e;
      }
    } finally {
      process.exit = origExit;
      console.error = origErr;
    }
    assert.equal(exitCode, 1);
  });

  test('self-check writes output to stderr (Go launcher compat)', async () => {
    const { runSelfCheck } = require('../src/self-check.ts');
    const stderrChunks = [];
    const stdoutChunks = [];
    const origStderrWrite = process.stderr.write.bind(process.stderr);
    const origStdoutWrite = process.stdout.write.bind(process.stdout);
    const origExit = process.exit;
    // Intercept process.stderr.write (used by shared runSelfCheck)
    process.stderr.write = (...args) => { stderrChunks.push(String(args[0])); return true; };
    // console.log / process.stdout.write must not be called
    process.stdout.write = (...args) => { stdoutChunks.push(String(args[0])); return true; };
    process.exit = (code) => { throw Object.assign(new Error('exit'), { exitCode: code }); };
    try {
      await runSelfCheck(false);
    } catch (e) {
      if (!e || e.message !== 'exit') {
        throw e;
      }
    } finally {
      process.stderr.write = origStderrWrite;
      process.stdout.write = origStdoutWrite;
      process.exit = origExit;
    }
    assert.ok(stderrChunks.length > 0, 'self-check must write to stderr');
    assert.ok(stderrChunks.join('').includes('[ok]'), 'stderr must include [ok] check output');
    assert.equal(stdoutChunks.length, 0, 'self-check must not write to stdout');
  });

  test('CLI_SELF_CHECK_QUIET suppresses all output', async () => {
    const { runCli } = require('../src/cli.ts');
    const origExit = process.exit;
    const origLog = console.log;
    const origErr = console.error;
    const logged = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    process.exit = (code) => { throw new Error(`exit:${code}`); };
    console.log = (...a) => logged.push(a.join(' '));
    console.error = (...a) => logged.push(a.join(' '));
    process.env['CLI_SELF_CHECK_QUIET'] = '1';
    try {
      await runCli(['cli', 'self-check'], {
        send: async () => ({}),
        startDaemon: () => {},
        configDir: require('node:os').tmpdir(),
      });
    } catch (e) {
      if (!(e instanceof Error) || !e.message.startsWith('exit:')) {
        throw e;
      }
    } finally {
      process.exit = origExit;
      console.log = origLog;
      console.error = origErr;
      delete process.env['CLI_SELF_CHECK_QUIET'];
    }
    assert.equal(logged.length, 0, `quiet mode must produce no output, got: ${JSON.stringify(logged)}`);
  });
});

// ---------------------------------------------------------------------------
// orch server start -- daemon auto-start
// ---------------------------------------------------------------------------

describe('orch server start -- daemon auto-start', () => {
  // BUG REGRESSION: when the daemon is not running (no config.port),
  // 'orch server start' must call startDaemon() automatically before starting
  // the dashboard server. Without this, the UI loads but shows 503 "daemon not running".
  test('calls startDaemon when config.port is absent', async () => {
    const fs = require('node:fs');
    const os = require('node:os');
    const path = require('node:path');
    const { spawn } = require('node:child_process');
    const { createInterface } = require('node:readline');

    const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orch-server-autostart-'));
    // No config.port -- daemon not running
    let daemonStartCalled = false;

    // startDaemon mock: writes a fake config.port so waitForDaemon resolves
    const mockStartDaemon = () => {
      daemonStartCalled = true;
      fs.writeFileSync(path.join(configDir, 'config.port'), JSON.stringify({
        sdkVersion: 1, port: 19997, pid: 99998, startedAt: new Date().toISOString(),
      }));
    };

    // Start server via runCli -- it will spawn the actual server binary
    // We need to kill it after verification
    const SERVER_BIN = path.join(__dirname, '..', 'server', 'dist', 'index.js');
    if (!fs.existsSync(SERVER_BIN)) {
      // Skip if server binary not built (CI should always have it)
      return;
    }

    const origExit = process.exit;
    process.exit = () => { throw Object.assign(new Error('exit'), { exitCode: 0 }); };
    try {
      await runCli(['server', 'start'], {
        send: async () => ({}),
        startDaemon: mockStartDaemon,
        configDir,
      });
    } catch (e) {
      if (!(e instanceof Error) || e.message !== 'exit') {
        throw e;
      }
    } finally {
      process.exit = origExit;
      // Stop the dashboard server if it started
      const dashFile = path.join(configDir, 'config.dashboard');
      if (fs.existsSync(dashFile)) {
        try {
          const info = JSON.parse(fs.readFileSync(dashFile, 'utf8'));
          process.kill(info.pid, 'SIGTERM');
        } catch { /* already gone */ }
        try { fs.unlinkSync(dashFile); } catch { /* ok */ }
      }
    }

    assert.ok(daemonStartCalled, 'startDaemon must be called automatically when config.port is absent');
  });
});

// ---------------------------------------------------------------------------
// orch list --verbose (Bug C1: should show last run time and exit code)
// ---------------------------------------------------------------------------

describe('orch list --verbose', () => {
  test('calls both list-jobs and list-state', async () => {
    const jobs = [{ id: 'my-job', type: 'cron', label: 'My Job', enabled: true, schedule: '0 * * * *' }];
    const stateMap = { 'my-job': [{ startedAt: '2026-09-01T10:00:00Z', exitCode: 0, pid: 123 }] };

    let listStateCalled = false;
    const calls = [];
    const deps = {
      send: async (command, payload) => {
        calls.push({ command, payload });
        if (command === 'list-jobs') {
          return jobs;
        }
        if (command === 'list-state') { listStateCalled = true; return stateMap; }
        return {};
      },
      startDaemon: async () => {},
      configDir: '/tmp/orch-test',
    };

    const output = [];
    const origLog = console.log;
    // Make TTY detection return true so verbose path is taken
    const origIsTTY = process.stdout.isTTY;
    process.stdout.isTTY = true;
    console.log = (...a) => output.push(a.join(' '));
    try {
      await require('../src/cli').runCli(['list', '--verbose'], deps);
    } finally {
      console.log = origLog;
      process.stdout.isTTY = origIsTTY;
    }

    assert.ok(listStateCalled, 'list-state must be called for --verbose');
    const line = output[0] ?? '';
    assert.ok(line.includes('2026-09-01T10:00:00Z'), `verbose line must include startedAt, got: ${line}`);
    assert.ok(line.includes('exit=0'), `verbose line must include exitCode, got: ${line}`);
  });

  test('without --verbose, list-state is NOT called', async () => {
    const jobs = [{ id: 'my-job', type: 'cron', label: 'My Job', enabled: true, schedule: '0 * * * *' }];
    let listStateCalled = false;
    const deps = {
      send: async (command) => {
        if (command === 'list-jobs') {
          return jobs;
        }
        if (command === 'list-state') { listStateCalled = true; return {}; }
        return {};
      },
      startDaemon: async () => {},
      configDir: '/tmp/orch-test',
    };

    const origLog = console.log;
    const origIsTTY = process.stdout.isTTY;
    process.stdout.isTTY = true;
    console.log = () => {};
    try {
      await require('../src/cli').runCli(['list'], deps);
    } finally {
      console.log = origLog;
      process.stdout.isTTY = origIsTTY;
    }

    assert.equal(listStateCalled, false, 'list-state must NOT be called without --verbose');
  });

  test('shows dash when no state available', async () => {
    const jobs = [{ id: 'my-job', type: 'cron', label: 'My Job', enabled: true, schedule: '0 * * * *' }];
    const deps = {
      send: async (command) => {
        if (command === 'list-jobs') {
          return jobs;
        }
        if (command === 'list-state') {
          return {};
        }
        return {};
      },
      startDaemon: async () => {},
      configDir: '/tmp/orch-test',
    };

    const output = [];
    const origLog = console.log;
    const origIsTTY = process.stdout.isTTY;
    process.stdout.isTTY = true;
    console.log = (...a) => output.push(a.join(' '));
    try {
      await require('../src/cli').runCli(['list', '--verbose'], deps);
    } finally {
      console.log = origLog;
      process.stdout.isTTY = origIsTTY;
    }

    const line = output[0] ?? '';
    assert.ok(line.includes('last=-'), `must show last=- when no state, got: ${line}`);
    assert.ok(line.includes('exit=-'), `must show exit=- when no state, got: ${line}`);
  });
});


describe('VbsLauncher.runLine', () => {
  const { VbsLauncher } = require('../src/windows/VbsLauncher');

  test('balances quotes with and without extra args', () => {
    for (const line of [
      VbsLauncher.runLine('C:\node.exe'),
      VbsLauncher.runLine('C:\node.exe', ['C:\s.js']),
      VbsLauncher.runLine('C:\node.exe', ['C:\s.js', '--a', '--b=1']),
    ]) {
      assert.equal((line.match(/"/g) ?? []).length % 2, 0, `odd quote count in: ${line}`);
      assert.ok(line.endsWith('", 0, False'), `literal not closed: ${line}`);
    }
  });

  test('doubles quotes found in the exe path or the args', () => {
    const line = VbsLauncher.runLine('C:\a"b.exe', ['x"y']);
    assert.ok(line.includes('C:\a""b.exe'), 'exe quote not doubled');
    assert.ok(line.includes('x""y'), 'arg quote not doubled');
    assert.equal((line.match(/"/g) ?? []).length % 2, 0, 'odd quote count');
  });
});

// ---------------------------------------------------------------------------
// orch kill -- the daemon exposed kill-job and the UI used it, but the CLI had no way in
// ---------------------------------------------------------------------------

describe('orch kill', () => {
  // Routes per command: kill resolves the job before killing it, so a single sendResult
  // cannot express the two answers.
  async function runKill(argv, results) {
    const calls = [];
    const deps = {
      send: async (command, payload) => {
        calls.push({ command, payload });
        if (!(command in results)) {
          throw new Error(`unexpected command: ${command}`);
        }
        return results[command];
      },
      startDaemon: async () => {},
      configDir: '/tmp/orch-test',
    };
    let exitCode = 0;
    const origExit = process.exit;
    process.exit = (code) => { exitCode = code ?? 0; throw Object.assign(new Error('exit'), { exitCode }); };
    try { await runCli(argv, deps); } catch (e) { if (e.message !== 'exit') {
      throw e;
    } } finally { process.exit = origExit; }
    return { calls, exitCode };
  }

  test('resolves the job then kills it', async () => {
    const { calls, exitCode } = await runKill(['kill', 'my-job'], {
      'get-job': { id: 'my-job' },
      'kill-job': { killed: true },
    });
    assert.deepEqual(calls.map(c => c.command), ['get-job', 'kill-job']);
    assert.deepEqual(calls[1].payload, { id: 'my-job' });
    assert.equal(exitCode, 0);
  });

  // The id is still offered to kill-job: a removed job can have a run going (orch remove says so), and only the
  // daemon knows. Nothing running under it is a typo, answered as unknown.
  test('an unknown id with no run going fails as unknown', async () => {
    const { calls, exitCode } = await runKill(['kill', 'typo'], { 'get-job': null, 'kill-job': { killed: false } });
    assert.deepEqual(calls.map(c => c.command), ['get-job', 'kill-job']);
    assert.equal(exitCode, 1);
  });

  test('a job that is not running is not an error', async () => {
    const { exitCode } = await runKill(['kill', 'idle'], {
      'get-job': { id: 'idle' },
      'kill-job': { killed: false },
    });
    assert.equal(exitCode, 0, 'asking a stopped job to stop is idempotent');
  });

  test('a missing id fails before touching the daemon', async () => {
    const { calls, exitCode } = await runKill(['kill'], {});
    assert.deepEqual(calls, []);
    assert.equal(exitCode, 1);
  });

  // `terminate` shares the handler, so it must share the invariants too. An alias that skipped
  // the get-job resolution would answer "not running" for a typo, which is what the resolution
  // exists to prevent.
  test('terminate is the same command, invariants included', async () => {
    const killed = await runKill(['terminate', 'my-job'], {
      'get-job': { id: 'my-job' },
      'kill-job': { killed: true },
    });
    assert.deepEqual(killed.calls.map(c => c.command), ['get-job', 'kill-job']);
    assert.equal(killed.exitCode, 0);

    const unknown = await runKill(['terminate', 'typo'], { 'get-job': null, 'kill-job': { killed: false } });
    assert.deepEqual(unknown.calls.map(c => c.command), ['get-job', 'kill-job'],
      'the alias resolves the id the same way: a typo is unknown, a removed job with a run going is killed');
    assert.equal(unknown.exitCode, 1);
  });
});
